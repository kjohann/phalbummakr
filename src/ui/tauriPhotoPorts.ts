import { Channel, invoke } from "@tauri-apps/api/core";
import type { ContentIndexBatch, OpeningScanEvent, Photo, PhotoScan } from "../core";
import { createRequestQueue } from "./requestQueue";

const queuedThumbnail = createRequestQueue(4);
const previewRequests = new Map<string, { revision: string | null; pending: boolean; promise: Promise<string> }>();
const MAX_CACHED_PREVIEWS = 8;
let scanSequence = 0;

function trimPreviewRequests() {
  while (previewRequests.size > MAX_CACHED_PREVIEWS) {
    const oldestCompleted = [...previewRequests].find(([, request]) => !request.pending);
    if (!oldestCompleted) return;
    previewRequests.delete(oldestCompleted[0]);
  }
}

function previewRequest(root: string, path: string, revision?: string): Promise<string> {
  const key = `${root}\0${path}`;
  const cached = previewRequests.get(key);
  if (cached?.pending) {
    if (revision) cached.revision = revision;
    previewRequests.delete(key);
    previewRequests.set(key, cached);
    return cached.promise;
  }
  if (cached && revision !== undefined && cached.revision === revision) {
    previewRequests.delete(key);
    previewRequests.set(key, cached);
    return cached.promise;
  }

  const request = invoke<string>("photo_preview", { root, path });
  const entry = { revision: revision ?? null, pending: true, promise: request };
  entry.promise = request.then((url) => {
    entry.pending = false;
    trimPreviewRequests();
    return url;
  }, (error: unknown) => {
    if (previewRequests.get(key) === entry) previewRequests.delete(key);
    throw error;
  });
  previewRequests.set(key, entry);
  trimPreviewRequests();
  return entry.promise;
}

export const tauriPhotoPorts = {
  index: (root: string, paths: string[]) => invoke<ContentIndexBatch>("index_photo_contents", { root, paths }),
  scan: (root: string, onEvent?: (event: OpeningScanEvent) => void, signal?: AbortSignal) => {
    const id = `${Date.now()}-${++scanSequence}`;
    const channel = new Channel<OpeningScanEvent>();
    let started = false;
    const cancel = () => {
      if (started) void invoke("cancel_photo_scan", { id }).catch((error: unknown) =>
        console.error("Could not cancel the Library scan:", error));
    };
    channel.onmessage = (event) => {
      started = true;
      if (signal?.aborted) cancel();
      else onEvent?.(event);
    };
    signal?.addEventListener("abort", cancel, { once: true });
    return invoke<PhotoScan>("scan_photos", { root, id, onEvent: channel })
      .finally(() => signal?.removeEventListener("abort", cancel));
  },
  /** Reads the Photos at `paths` as a scan would, such as after they were moved. */
  read: (root: string, paths: string[]) => invoke<Photo[]>("read_photos", { root, paths }),
  preview: (root: string, path: string) => previewRequest(root, path),
  prewarmPreview: (root: string, photo: Photo) => previewRequest(root, photo.path, photo.revision),
  pageThumbnail: (root: string, path: string, signal: AbortSignal) =>
    queuedThumbnail(signal, () => invoke<string>("photo_page_thumbnail", { root, path })),
  thumbnail(root: string, photo: Photo, signal: AbortSignal): Promise<string> {
    return queuedThumbnail(signal, () => invoke<string>("photo_thumbnail", { root, path: photo.path, revision: photo.revision }));
  },
};
