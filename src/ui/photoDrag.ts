import type { DragEvent } from "react";
import type { PlaceablePhoto } from "../core";

const PHOTO_TYPE = "application/x-phalbummakr-photo";
const PLACEMENT_TYPE = "application/x-phalbummakr-placement";
const LAYOUT_TYPE = "application/x-phalbummakr-layout";

/**
 * The in-app drag in progress. WebView2 can stop exposing a drag's types and data to every drop target
 * until restart, so targets read in-app drags from here rather than from the DataTransfer.
 */
type LocalDrag =
  | { type: typeof PHOTO_TYPE; photo: PlaceablePhoto & { thumbnail?: string } }
  | { type: typeof PLACEMENT_TYPE }
  | { type: typeof LAYOUT_TYPE; layoutId: string };
let localDrag: LocalDrag | null = null;
let listening = false;

function forgetLocalDrag() {
  localDrag = null;
}

function startLocalDrag(drag: LocalDrag) {
  if (!listening && typeof window !== "undefined") {
    // Capture runs before the source's own dragstart, so a drag that writes nothing inherits nothing.
    window.addEventListener("dragstart", forgetLocalDrag, true);
    window.addEventListener("dragend", forgetLocalDrag, true);
    // Bubbling, so drop targets read the drag first; a source removed by the drop gets no dragend here.
    window.addEventListener("drop", forgetLocalDrag);
    listening = true;
  }
  localDrag = drag;
}

/** The in-app drag of `type`, unless the DataTransfer shows it is another drag, such as files from outside the app. */
function localDragOf<T extends LocalDrag["type"]>(dataTransfer: DataTransfer, type: T): Extract<LocalDrag, { type: T }> | null {
  if (localDrag?.type !== type) return null;
  const types = Array.from(dataTransfer.types ?? []);
  return types.length === 0 || types.includes(type) ? localDrag as Extract<LocalDrag, { type: T }> : null;
}

function isCachedThumbnail(value: string): boolean {
  return /^data:image\/(?:png|jpeg);base64,/i.test(value);
}

export function writePhotoDrag(dataTransfer: DataTransfer, photo: PlaceablePhoto, thumbnail?: string) {
  const { path, width, height, orientation } = photo;
  const payload = { path, width, height, orientation, ...(thumbnail && isCachedThumbnail(thumbnail) ? { thumbnail } : {}) };
  // Pages place Photos; Folder drops can move or copy their files.
  dataTransfer.effectAllowed = "copyMove";
  dataTransfer.setData(PHOTO_TYPE, JSON.stringify(payload));
  startLocalDrag({ type: PHOTO_TYPE, photo: payload });
}

export function hasPhotoDrag(dataTransfer: DataTransfer): boolean {
  return localDragOf(dataTransfer, PHOTO_TYPE) !== null || Array.from(dataTransfer.types ?? []).includes(PHOTO_TYPE);
}

export function readPhotoDrag(dataTransfer: DataTransfer): (PlaceablePhoto & { thumbnail?: string }) | null {
  return parsePhotoDrag(dataTransfer) ?? localDragOf(dataTransfer, PHOTO_TYPE)?.photo ?? null;
}

function parsePhotoDrag(dataTransfer: DataTransfer): (PlaceablePhoto & { thumbnail?: string }) | null {
  if (!Array.from(dataTransfer.types ?? []).includes(PHOTO_TYPE)) return null;
  try {
    const value: unknown = JSON.parse(dataTransfer.getData(PHOTO_TYPE));
    if (typeof value !== "object" || value === null) return null;
    const { path, width, height, orientation, thumbnail } = value as Record<string, unknown>;
    if (typeof path !== "string" || typeof width !== "number" || typeof height !== "number"
      || typeof orientation !== "number" || (thumbnail !== undefined && typeof thumbnail !== "string")) return null;
    return {
      path, width, height, orientation,
      ...(typeof thumbnail === "string" && isCachedThumbnail(thumbnail) ? { thumbnail } : {}),
    };
  } catch {
    return null;
  }
}

/** A Photo starts being dragged from the element it is shown in. */
export type PhotoDragStart = (photo: string, event: DragEvent) => void;

/** The native snapshot is just the Photo; the live operation badge is rendered separately. */
export function writePhotoDragImage(dataTransfer: DataTransfer, picture: HTMLImageElement | null) {
  if (typeof dataTransfer.setDragImage !== "function") return;
  const image = document.createElement("div");
  image.className = "photo-drag-image";
  if (picture?.complete && picture.naturalWidth > 0) {
    const copy = picture.cloneNode() as HTMLImageElement;
    copy.alt = "";
    copy.removeAttribute("loading");
    image.append(copy);
  }
  document.body.append(image);
  dataTransfer.setDragImage(image, 20, 20);
  // The browser takes its snapshot of the drag image right away.
  setTimeout(() => image.remove());
}

/** Whether a dragleave left the element itself, not just moved onto one of its children. */
export function leftElement(event: { currentTarget: Element; relatedTarget: EventTarget | null }): boolean {
  return !(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget));
}

/** A placed Photo dragged by its handle onto another Slot; the dragging Album tracks which Slot it came from. */
export function writePlacementDrag(dataTransfer: DataTransfer) {
  dataTransfer.effectAllowed = "move";
  dataTransfer.setData(PLACEMENT_TYPE, "placement");
  startLocalDrag({ type: PLACEMENT_TYPE });
}

export function hasPlacementDrag(dataTransfer: DataTransfer): boolean {
  return localDragOf(dataTransfer, PLACEMENT_TYPE) !== null || Array.from(dataTransfer.types ?? []).includes(PLACEMENT_TYPE);
}

/** A Layout dragged from the Layout Library onto a Page. Only its id travels: the Layout is read from the shared Library on drop. */
export function writeLayoutDrag(dataTransfer: DataTransfer, layoutId: string) {
  dataTransfer.effectAllowed = "copy";
  dataTransfer.setData(LAYOUT_TYPE, layoutId);
  startLocalDrag({ type: LAYOUT_TYPE, layoutId });
}

export function hasLayoutDrag(dataTransfer: DataTransfer): boolean {
  return localDragOf(dataTransfer, LAYOUT_TYPE) !== null || Array.from(dataTransfer.types ?? []).includes(LAYOUT_TYPE);
}

export function readLayoutDrag(dataTransfer: DataTransfer): string | null {
  const written = Array.from(dataTransfer.types ?? []).includes(LAYOUT_TYPE) ? dataTransfer.getData(LAYOUT_TYPE) : "";
  return written || localDragOf(dataTransfer, LAYOUT_TYPE)?.layoutId || null;
}
