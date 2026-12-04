export interface Photo {
  /** Relative to the Library root, with forward slashes. */
  path: string;
  /** Unix milliseconds; EXIF wall-clock dates without a timezone are treated as UTC. */
  captureDate: number;
  width: number;
  height: number;
  orientation: number;
  revision: string;
}

/** A Photo's pixel size and EXIF orientation, as scanned. */
export type PhotoSize = Pick<Photo, "width" | "height" | "orientation">;

export interface PhotoScan {
  photos: Photo[];
  /** All scanned folders relative to the Library root, with forward slashes, including empty folders. */
  folders: string[];
  warnings: string[];
  /** Paths whose absence cannot be verified; a Folder includes its descendants and "" means the whole Library. */
  unverified: string[];
}

export type OpeningScanEvent =
  | { kind: "progress"; folder: string; processed: number }
  | { kind: "initial"; folder: string; photos: Photo[] };

export function isUnverified(path: string, areas: readonly string[]): boolean {
  return areas.some((area) => area === "" || path === area || path.startsWith(`${area}/`));
}

export interface PhotoPreviewPorts {
  /** An image URL for the cached editor preview of a Photo, never the original file. */
  preview(root: string, path: string): Promise<string>;
  pageThumbnail(root: string, path: string, signal: AbortSignal): Promise<string>;
}
