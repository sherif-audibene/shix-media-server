"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Breadcrumbs from "@mui/material/Breadcrumbs";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import CircularProgress from "@mui/material/CircularProgress";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import List from "@mui/material/List";
import ListItemButton from "@mui/material/ListItemButton";
import ListItemIcon from "@mui/material/ListItemIcon";
import ListItemText from "@mui/material/ListItemText";
import MuiLink from "@mui/material/Link";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import FolderIcon from "@mui/icons-material/Folder";
import FolderOpenIcon from "@mui/icons-material/FolderOpen";
import { api } from "@/trpc/react";
import type { VideoFile } from "@/schemas/video";

export interface MoveVideoDialogProps {
  /** Folder the video currently lives in. */
  folderId: string;
  video: VideoFile;
  onClose: () => void;
  /** Called after the file has been moved on disk. */
  onMoved: (moved: { folderId: string; videoId: string }) => void;
}

/**
 * Folder picker for moving a video. Browses the configured source folders
 * (and their sub-directories) one level at a time; the current location is
 * never a valid destination.
 */
export function MoveVideoDialog({
  folderId,
  video,
  onClose,
  onMoved,
}: MoveVideoDialogProps) {
  const t = useTranslations("Watch");
  const utils = api.useUtils();

  const slash = video.relPath.lastIndexOf("/");
  const currentDir = slash === -1 ? "" : video.relPath.slice(0, slash);

  // Destination being browsed: a configured root + a sub-path inside it.
  const [rootId, setRootId] = useState(folderId);
  const [dirPath, setDirPath] = useState("");

  const folders = api.folder.list.useQuery();
  const browse = api.folder.browse.useQuery({
    folderId: rootId,
    path: dirPath,
  });
  const move = api.folder.move.useMutation({
    onSuccess: (moved) => {
      void utils.invalidate();
      onMoved(moved);
    },
  });

  const rootLabel =
    folders.data?.find((folder) => folder.id === rootId)?.label ?? rootId;
  const dirs = browse.data ?? [];
  const segments = useMemo(() => {
    if (dirPath === "") return [];
    const parts = dirPath.split("/");
    return parts.map((name, i) => ({
      name,
      path: parts.slice(0, i + 1).join("/"),
    }));
  }, [dirPath]);
  const alreadyHere = rootId === folderId && dirPath === currentDir;

  return (
    <Dialog
      open
      onClose={() => !move.isPending && onClose()}
      fullWidth
      maxWidth="sm"
    >
      <DialogTitle>{t("moveTitle")}</DialogTitle>
      <DialogContent dividers>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t("moveBody", { name: video.name })}
        </Typography>

        <Typography
          variant="overline"
          color="text.secondary"
          component="div"
          sx={{ lineHeight: 1.5, mb: 0.5 }}
        >
          {t("moveFolder")}
        </Typography>
        <Stack
          direction="row"
          spacing={1}
          useFlexGap
          flexWrap="wrap"
          sx={{ mb: 1.5 }}
        >
          {(folders.data ?? []).map((folder) => (
            <Chip
              key={folder.id}
              icon={<FolderOpenIcon />}
              label={folder.label}
              color={folder.id === rootId ? "primary" : "default"}
              variant={folder.id === rootId ? "filled" : "outlined"}
              onClick={() => {
                setRootId(folder.id);
                setDirPath("");
                move.reset();
              }}
            />
          ))}
        </Stack>

        <Breadcrumbs aria-label={t("moveFolder")} sx={{ mb: 1 }}>
          {segments.length === 0 ? (
            <Typography color="text.primary">{rootLabel}</Typography>
          ) : (
            <MuiLink
              component="button"
              type="button"
              underline="hover"
              color="inherit"
              onClick={() => {
                setDirPath("");
                move.reset();
              }}
            >
              {rootLabel}
            </MuiLink>
          )}
          {segments.map((segment, i) =>
            i === segments.length - 1 ? (
              <Typography key={segment.path} color="text.primary">
                {segment.name}
              </Typography>
            ) : (
              <MuiLink
                key={segment.path}
                component="button"
                type="button"
                underline="hover"
                color="inherit"
                onClick={() => {
                  setDirPath(segment.path);
                  move.reset();
                }}
              >
                {segment.name}
              </MuiLink>
            ),
          )}
        </Breadcrumbs>

        <List
          dense
          sx={{
            border: 1,
            borderColor: "divider",
            borderRadius: 1,
            minHeight: 160,
            maxHeight: 280,
            overflowY: "auto",
          }}
        >
          {browse.isPending ? (
            <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
              <CircularProgress size={24} />
            </Box>
          ) : browse.isError ? (
            <Alert severity="error" sx={{ m: 1 }}>
              {browse.error.message}
            </Alert>
          ) : dirs.length === 0 ? (
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ py: 4, textAlign: "center" }}
            >
              {t("moveEmpty")}
            </Typography>
          ) : (
            dirs.map((dir) => (
              <ListItemButton
                key={dir.path}
                onClick={() => {
                  setDirPath(dir.path);
                  move.reset();
                }}
              >
                <ListItemIcon sx={{ minWidth: 36 }}>
                  <FolderIcon color="primary" />
                </ListItemIcon>
                <ListItemText primary={dir.name} />
                <ChevronRightIcon
                  fontSize="small"
                  sx={{ color: "text.secondary" }}
                />
              </ListItemButton>
            ))
          )}
        </List>

        {alreadyHere && (
          <Typography
            variant="caption"
            color="text.secondary"
            sx={{ display: "block", mt: 1 }}
          >
            {t("moveSameFolder")}
          </Typography>
        )}
        {move.isError && (
          <Alert severity="error" sx={{ mt: 1.5 }}>
            {move.error.message}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button disabled={move.isPending} onClick={onClose}>
          {t("cancel")}
        </Button>
        <Button
          variant="contained"
          disabled={move.isPending || alreadyHere || !browse.isSuccess}
          onClick={() =>
            move.mutate({
              folderId,
              videoId: video.id,
              destFolderId: rootId,
              destDir: dirPath,
            })
          }
        >
          {t("moveHere")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
