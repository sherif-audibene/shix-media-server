import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { constants, promises as fs } from "node:fs";
import path from "node:path";
import { router, publicProcedure, protectedProcedure } from "@/server/trpc";
import {
  encodeVideoId,
  getFolder,
  getFolders,
  getVideoFile,
  invalidateVideoScan,
  listFolderTree,
  listSubdirectories,
  listVideos,
  resolveInsideFolder,
  resolveVideoPath,
  videoSubPath,
} from "@/server/config/folders";
import {
  isFavorite,
  moveFavorite,
  readFavorites,
  setFavorite,
} from "@/server/data/favorites";
import {
  listVideosInputSchema,
  listVideosOutputSchema,
  videoDirectorySchema,
  videoFileSchema,
  videoFolderNodeSchema,
  videoFolderSchema,
  videoRefSchema,
} from "@/schemas/video";

export const folderRouter = router({
  /** Configured source folders (id + label only — no fs paths leak out). */
  list: publicProcedure
    .output(z.array(videoFolderSchema))
    .query(() => getFolders().map(({ id, label }) => ({ id, label }))),

  /** All video files inside one configured folder. */
  videos: publicProcedure
    .input(listVideosInputSchema)
    .output(listVideosOutputSchema)
    .query(async ({ input }) => {
      const folder = getFolder(input.folderId);
      if (!folder) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Unknown folder" });
      }
      const all = await listVideos(folder);

      const scoped =
        input.subPath === undefined
          ? all
          : all.filter((v) => videoSubPath(v.relPath) === input.subPath);

      const term = input.search?.toLowerCase();
      const matched = term
        ? scoped.filter(
            (v) =>
              v.name.toLowerCase().includes(term) ||
              v.relPath.toLowerCase().includes(term),
          )
        : scoped;

      const total = matched.length;
      const start = input.page * input.pageSize;
      const videos = matched.slice(start, start + input.pageSize);

      return {
        folder: { id: folder.id, label: folder.label, videoCount: total },
        videos,
        total,
        page: input.page,
        pageSize: input.pageSize,
      };
    }),

  /** The folder's directory tree (for Explorer-style drill-down navigation). */
  tree: publicProcedure
    .input(z.object({ folderId: z.string().min(1) }))
    .output(z.array(videoFolderNodeSchema))
    .query(async ({ input }) => {
      const folder = getFolder(input.folderId);
      if (!folder) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Unknown folder" });
      }
      return listFolderTree(folder);
    }),

  /** Single video's metadata by id (used by the watch page). */
  video: publicProcedure
    .input(
      z.object({ folderId: z.string().min(1), videoId: z.string().min(1) }),
    )
    .output(videoFileSchema)
    .query(async ({ input }) => {
      const folder = getFolder(input.folderId);
      if (!folder) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Unknown folder" });
      }
      const video = await getVideoFile(folder, input.videoId);
      if (!video) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Unknown video" });
      }
      return video;
    }),

  /** Favourited videos across all folders (stale entries are skipped). */
  favorites: protectedProcedure
    .output(z.array(z.object({ folderId: z.string(), video: videoFileSchema })))
    .query(async () => {
      const resolved = await Promise.all(
        (await readFavorites()).map(async ({ folderId, videoId }) => {
          const folder = getFolder(folderId);
          const video = folder && (await getVideoFile(folder, videoId));
          return video ? { folderId, video } : null;
        }),
      );
      return resolved.filter((f) => f !== null);
    }),

  isFavorite: protectedProcedure
    .input(videoRefSchema)
    .output(z.boolean())
    .query(({ input }) => isFavorite(input)),

  setFavorite: protectedProcedure
    .input(videoRefSchema.extend({ favorite: z.boolean() }))
    .output(z.boolean())
    .mutation(({ input: { favorite, ...ref } }) => setFavorite(ref, favorite)),

  /** Permanently delete a video file from disk (no trash, no undo). */
  delete: protectedProcedure
    .input(videoRefSchema)
    .mutation(async ({ input }) => {
      const folder = getFolder(input.folderId);
      const resolved = folder && resolveVideoPath(folder, input.videoId);
      if (!resolved) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Unknown video" });
      }
      await fs.unlink(resolved.absPath);
      invalidateVideoScan(input.folderId);
      await setFavorite(input, false);
    }),

  /** Immediate sub-directories of a folder-relative path (for the move picker). */
  browse: publicProcedure
    .input(
      z.object({
        folderId: z.string().min(1),
        path: z.string().max(1024).default(""),
      }),
    )
    .output(z.array(videoDirectorySchema))
    .query(async ({ input }) => {
      const folder = getFolder(input.folderId);
      if (!folder) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Unknown folder" });
      }
      const dirs = await listSubdirectories(folder, input.path);
      if (!dirs) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Unknown directory",
        });
      }
      return dirs;
    }),

  /**
   * Move a video to another directory inside the configured folders (same
   * folder or another one). Never overwrites an existing file.
   */
  move: protectedProcedure
    .input(
      videoRefSchema.extend({
        destFolderId: z.string().min(1),
        /** Destination directory relative to the destination root ("" = root). */
        destDir: z.string().max(1024).default(""),
      }),
    )
    .output(videoRefSchema)
    .mutation(async ({ input }) => {
      const sourceFolder = getFolder(input.folderId);
      const source =
        sourceFolder && resolveVideoPath(sourceFolder, input.videoId);
      if (!source) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Unknown video" });
      }

      const destFolder = getFolder(input.destFolderId);
      const destDirAbs =
        destFolder && resolveInsideFolder(destFolder, input.destDir);
      if (!destFolder || !destDirAbs) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Unknown destination folder",
        });
      }
      const isDir = await fs.stat(destDirAbs).then(
        (stat) => stat.isDirectory(),
        () => false,
      );
      if (!isDir) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Unknown destination folder",
        });
      }

      const targetAbs = path.join(destDirAbs, path.basename(source.absPath));
      if (targetAbs === source.absPath) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "The video is already in that folder",
        });
      }
      const exists = await fs.access(targetAbs).then(
        () => true,
        () => false,
      );
      if (exists) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "A file with that name already exists there",
        });
      }

      try {
        await fs.rename(source.absPath, targetAbs);
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "EXDEV") throw err;
        // Cross-device move: copy, then remove the original.
        await fs.copyFile(source.absPath, targetAbs, constants.COPYFILE_EXCL);
        await fs.unlink(source.absPath);
      }

      invalidateVideoScan(sourceFolder.id);
      invalidateVideoScan(destFolder.id);

      const moved = {
        folderId: destFolder.id,
        videoId: encodeVideoId(path.relative(destFolder.path, targetAbs)),
      };
      await moveFavorite(input, moved);
      return moved;
    }),
});
