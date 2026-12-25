import { z } from "zod";

/** A configured source folder, as exposed to the client (no fs path). */
export const videoFolderSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  videoCount: z.number().int().min(0).optional(),
});
export type VideoFolder = z.infer<typeof videoFolderSchema>;

/** A single video file discovered inside a folder. */
export const videoFileSchema = z.object({
  /** base64url-encoded path relative to the folder root (URL-safe id). */
  id: z.string().min(1),
  name: z.string().min(1),
  /** Path relative to the folder root (for showing sub-directory context). */
  relPath: z.string(),
  ext: z.string(),
  mimeType: z.string(),
  size: z.number().int().min(0),
  modifiedAt: z.date(),
});
export type VideoFile = z.infer<typeof videoFileSchema>;

/**
 * A node in a folder's directory tree — every directory in the hierarchy,
 * including intermediate ones that only contain sub-folders. Powers the
 * Windows-Explorer-style drill-down navigation.
 */
export const videoFolderNodeSchema = z.object({
  /** Full folder-relative path ("" = the folder root). */
  path: z.string(),
  /** Last path segment (display name; "" for the root). */
  name: z.string(),
  /** Videos directly in this directory (excluding sub-folders). */
  videoCount: z.number().int().min(0),
  /** Videos in this directory and all of its descendants. */
  totalCount: z.number().int().min(0),
});
export type VideoFolderNode = z.infer<typeof videoFolderNodeSchema>;

/** An immediate sub-directory inside a configured folder. */
export const videoDirectorySchema = z.object({
  /** Last path segment (display name). */
  name: z.string().min(1),
  /** Directory path relative to the folder root ("" = the root itself). */
  path: z.string(),
});
export type VideoDirectory = z.infer<typeof videoDirectorySchema>;

/** Identifies one video: its configured folder + its folder-relative id. */
export const videoRefSchema = z.object({
  folderId: z.string().min(1),
  videoId: z.string().min(1),
});

export const listVideosInputSchema = z.object({
  folderId: z.string().min(1),
  search: z.string().trim().max(200).optional(),
  /** Restrict to a single sub-directory ("" = root). Omit to list all. */
  subPath: z.string().max(1024).optional(),
  page: z.number().int().min(0).default(0),
  pageSize: z.number().int().min(1).max(500).default(100),
});
export type ListVideosInput = z.infer<typeof listVideosInputSchema>;

export const listVideosOutputSchema = z.object({
  folder: videoFolderSchema,
  videos: z.array(videoFileSchema),
  /** Total matching the search, before pagination. */
  total: z.number().int().min(0),
  page: z.number().int().min(0),
  pageSize: z.number().int().min(1),
});
export type ListVideosOutput = z.infer<typeof listVideosOutputSchema>;
