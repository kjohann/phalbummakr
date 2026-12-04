import { DEFAULT_PLACEHOLDER, validateSlots, type Slot } from "./slots";

/** A margin in mm per axis: `x` applies to the left and right edges, `y` to the top and bottom. */
export interface EdgeMargins {
  x: number;
  y: number;
}

type PageSize =
  | { size: "A4"; orientation: "landscape"; widthMm?: never; heightMm?: never }
  | { size: "custom"; orientation: "custom"; widthMm: number; heightMm: number };

export type PageFormat = PageSize & {
  bleedMm: EdgeMargins;
  safeZoneMm: EdgeMargins;
  dpi: number;
  /** The Effective Resolution threshold: Placements below it are flagged. */
  minEffectiveDpi: number;
};

export const DEFAULT_BLEED_MM = 3;
export const DEFAULT_SAFE_ZONE_MM = 5;
export const DEFAULT_MIN_EFFECTIVE_DPI = 150;

export interface Page {
  id: string;
  background: "#ffffff";
  slots: Slot[];
}

export interface Album {
  schemaVersion: 2;
  title: string;
  pageFormat: PageFormat;
  pages: Page[];
}

export interface AlbumOptions {
  name: string;
  dimensions?: PageDimensions;
  pageCount?: number;
  bleedMm?: EdgeMargins;
  safeZoneMm?: EdgeMargins;
  dpi?: number;
  minEffectiveDpi?: number;
}

export interface Spread {
  left: Page | null;
  right: Page | null;
}

export function albumSpreads(album: Album): Spread[] {
  const spreads: Spread[] = [{ left: null, right: album.pages[0] }];
  for (let index = 1; index < album.pages.length; index += 2) {
    spreads.push({ left: album.pages[index], right: album.pages[index + 1] ?? null });
  }
  return spreads;
}

function pageIndex(album: Album, id: string): number {
  const index = album.pages.findIndex((page) => page.id === id);
  if (index === -1) throw new Error("Page not found in Album.");
  return index;
}

function unusedPageId(album: Album): string {
  const ids = new Set(album.pages.map((page) => page.id));
  let number = 1;
  while (ids.has(`page-${number}`)) number += 1;
  return `page-${number}`;
}

function spreadInsertionIndex(index: number, pageCount: number): number {
  return Math.min(index + (index % 2 === 1 ? 2 : 1), pageCount - 1);
}

export function addPage(album: Album, afterId: string): Album {
  const index = pageIndex(album, afterId);
  validatePageCount(album.pages.length + 2);
  const pages = [...album.pages];
  const first: Page = { id: unusedPageId(album), background: "#ffffff", slots: [] };
  const second: Page = { id: unusedPageId({ ...album, pages: [...pages, first] }), background: "#ffffff", slots: [] };
  const insertion = spreadInsertionIndex(index, pages.length);
  pages.splice(insertion, 0, first, second);
  return { ...album, pages };
}

export function duplicatePage(album: Album, id: string): Album {
  const index = pageIndex(album, id);
  const added = addPage(album, id);
  const insertion = spreadInsertionIndex(index, album.pages.length);
  const copyIndex = insertion + (index % 2 === 0 && index !== album.pages.length - 1 ? 1 : 0);
  const pages = [...added.pages];
  pages[copyIndex] = { ...structuredClone(album.pages[index]), id: pages[copyIndex].id };
  return { ...added, pages };
}

export function deletePage(album: Album, id: string): Album {
  const index = pageIndex(album, id);
  const pages = [...album.pages];
  if (index === 0 || index === pages.length - 1) {
    pages[index] = { ...pages[index], slots: [] };
  } else {
    pages.splice(index % 2 === 1 ? index : index - 1, 2);
  }
  return { ...album, pages };
}

export function movePage(album: Album, id: string, toIndex: number): Album {
  const index = pageIndex(album, id);
  if (!Number.isInteger(toIndex) || toIndex < 0 || toIndex >= album.pages.length) {
    throw new Error("Page position must be within the Album.");
  }
  const pages = [...album.pages];
  const [page] = pages.splice(index, 1);
  pages.splice(toIndex, 0, page);
  return { ...album, pages };
}

export const MM_PER_INCH = 25.4;

export interface PageDimensions {
  widthMm: number;
  heightMm: number;
}

export function pageDimensions(format: PageFormat): PageDimensions {
  if (format.size === "custom") {
    return { widthMm: format.widthMm, heightMm: format.heightMm };
  }
  return { widthMm: 297, heightMm: 210 };
}

function formatDimensions(dimensions: PageDimensions): PageSize {
  return dimensions.widthMm === 297 && dimensions.heightMm === 210
    ? { size: "A4", orientation: "landscape" }
    : { size: "custom", orientation: "custom", ...dimensions };
}

type PrintSettings = Pick<PageFormat, "bleedMm" | "safeZoneMm" | "dpi" | "minEffectiveDpi">;

function changeFormatDimensions(format: PageFormat, dimensions: PageDimensions, changes: Partial<PrintSettings>): PageFormat {
  return {
    bleedMm: format.bleedMm, safeZoneMm: format.safeZoneMm,
    dpi: format.dpi, minEffectiveDpi: format.minEffectiveDpi,
    ...changes, ...formatDimensions(dimensions),
  };
}

export function scaleAlbum(album: Album, factor: number, changes: Partial<PrintSettings> = {}): Album {
  if (!Number.isFinite(factor) || factor <= 0) throw new Error("Scale must be a positive number.");
  const { widthMm, heightMm } = pageDimensions(album.pageFormat);
  const scaled: Album = {
    ...album,
    pageFormat: changeFormatDimensions(album.pageFormat, { widthMm: widthMm * factor, heightMm: heightMm * factor }, changes),
    pages: album.pages.map((page) => ({
      ...page,
      slots: page.slots.map((slot) => slot.type === "text"
        ? { ...slot, style: { ...slot.style, fontSize: slot.style.fontSize * factor } }
        : slot),
    })),
  };
  validateAlbum(scaled);
  return scaled;
}

export function adjustPageBoundary(album: Album, dimensions: PageDimensions, changes: Partial<PrintSettings> = {}): Album {
  const { widthMm, heightMm } = dimensions;
  if (!Number.isFinite(widthMm) || widthMm <= 0 || !Number.isFinite(heightMm) || heightMm <= 0) {
    throw new Error("Page dimensions must be positive numbers.");
  }
  const old = pageDimensions(album.pageFormat);
  const safe = album.pageFormat.safeZoneMm;
  const tolerance = 1e-8;
  if (old.widthMm - safe.x > widthMm + tolerance || old.heightMm - safe.y > heightMm + tolerance) {
    throw new Error("The current Safe Zone does not fit the proposed Page boundary. Apply margin changes first.");
  }
  // Slot rectangles already represent their rotated, Page-space bounding boxes.
  const affected = album.pages.flatMap((page, index) => page.slots.some((slot) =>
    slot.x * old.widthMm < -tolerance || slot.y * old.heightMm < -tolerance
    || (slot.x + slot.width) * old.widthMm > widthMm + tolerance
    || (slot.y + slot.height) * old.heightMm > heightMm + tolerance) ? [index + 1] : []);
  if (affected.length) throw new Error(`Slots outside the proposed Page boundary on Pages ${affected.join(", ")}. Fix those Pages first.`);
  const adjusted: Album = {
    ...album,
    pageFormat: changeFormatDimensions(album.pageFormat, dimensions, changes),
    pages: album.pages.map((page) => ({
      ...page,
      slots: page.slots.map((slot) => ({
        ...slot,
        x: slot.x * old.widthMm / widthMm,
        y: slot.y * old.heightMm / heightMm,
        width: slot.width * old.widthMm / widthMm,
        height: slot.height * old.heightMm / heightMm,
        ...(slot.type === "text" && slot.minTextHeight !== undefined ? {
          minTextHeight: slot.minTextHeight * (slot.rotation === 90 || slot.rotation === 270 ? old.widthMm / widthMm : old.heightMm / heightMm),
        } : {}),
      })),
    })),
  };
  validateAlbum(adjusted);
  return adjusted;
}

export function createAlbum(options: AlbumOptions): Album {
  const pageCount = options.pageCount ?? 2;
  validatePageCount(pageCount);
  const album: Album = {
    schemaVersion: 2,
    title: options.name,
    pageFormat: {
      ...formatDimensions(options.dimensions ?? { widthMm: 297, heightMm: 210 }),
      bleedMm: { ...(options.bleedMm ?? { x: DEFAULT_BLEED_MM, y: DEFAULT_BLEED_MM }) },
      safeZoneMm: { ...(options.safeZoneMm ?? { x: DEFAULT_SAFE_ZONE_MM, y: DEFAULT_SAFE_ZONE_MM }) },
      dpi: options.dpi ?? 300,
      minEffectiveDpi: options.minEffectiveDpi ?? DEFAULT_MIN_EFFECTIVE_DPI,
    },
    pages: Array.from({ length: pageCount }, (_, index) => ({
      id: `page-${index + 1}`,
      background: "#ffffff",
      slots: [],
    })),
  };
  validateAlbum(album);
  return album;
}

export function serializeAlbum(album: Album): string {
  validateAlbum(album);
  return JSON.stringify(album, null, 2);
}

export function deserializeAlbum(json: string): Album {
  const album: unknown = JSON.parse(json);
  const format = (album as { pageFormat?: unknown } | null)?.pageFormat;
  if (typeof format === "object" && format !== null && !Array.isArray(format)) {
    const fields = format as Record<string, unknown>;
    if (!("minEffectiveDpi" in fields)) fields.minEffectiveDpi = DEFAULT_MIN_EFFECTIVE_DPI;
    // Older Albums have one Bleed and Safe Zone for every edge.
    for (const key of ["bleedMm", "safeZoneMm"]) {
      if (typeof fields[key] === "number") fields[key] = { x: fields[key], y: fields[key] };
    }
  }
  validateAlbum(album);
  for (const page of album.pages) {
    for (const slot of page.slots) {
      if (slot.placement) slot.placement.fit ??= false;
      if (slot.type === "text") {
        slot.style.underline ??= false;
        slot.style.direction ??= "horizontal";
        slot.placeholder ??= DEFAULT_PLACEHOLDER;
      }
    }
  }
  return album;
}

function record(value: unknown, keys: string[]): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every((key) => key in value);
}

function validatePageCount(count: number): void {
  if (!Number.isInteger(count) || count < 2 || count > 10000 || count % 2 !== 0) {
    throw new Error("Page count must be an even number between 2 and 10000.");
  }
}

function validateAlbum(value: unknown): asserts value is Album {
  if (record(value, ["schemaVersion", "title", "pageFormat", "startingSide", "pages"])
    && value.schemaVersion === 2 && Array.isArray(value.pages)) {
    validatePageCount(value.pages.length);
  }
  if (!record(value, ["schemaVersion", "title", "pageFormat", "pages"]) || value.schemaVersion !== 2) {
    throw new Error("Unsupported or invalid Album schema.");
  }
  if (typeof value.title !== "string") {
    throw new Error("Album title must be text.");
  }
  const format = value.pageFormat;
  if (!(record(format, ["size", "orientation", "bleedMm", "safeZoneMm", "dpi", "minEffectiveDpi"])
      && format.size === "A4" && format.orientation === "landscape")
    && !(record(format, ["size", "orientation", "widthMm", "heightMm", "bleedMm", "safeZoneMm", "dpi", "minEffectiveDpi"])
      && format.size === "custom" && format.orientation === "custom"
      && typeof format.widthMm === "number" && Number.isFinite(format.widthMm) && format.widthMm > 0
      && typeof format.heightMm === "number" && Number.isFinite(format.heightMm) && format.heightMm > 0)) {
    throw new Error("Page dimensions are invalid or unsupported.");
  }
  for (const key of ["bleedMm", "safeZoneMm"] as const) {
    if (!record(format[key], ["x", "y"])) throw new Error(`${key === "bleedMm" ? "Bleed" : "Safe Zone"} is invalid.`);
  }
  const bleed = format.bleedMm as Record<string, unknown>;
  const safeZone = format.safeZoneMm as Record<string, unknown>;
  const { widthMm, heightMm } = pageDimensions(format as unknown as PageFormat);
  for (const [label, number, limit, positive] of [
    ["Left/right Bleed", bleed.x, Infinity, false],
    ["Top/bottom Bleed", bleed.y, Infinity, false],
    ["Left/right Safe Zone", safeZone.x, widthMm / 2, false],
    ["Top/bottom Safe Zone", safeZone.y, heightMm / 2, false],
    ["Export resolution", format.dpi, Infinity, true],
    ["Effective Resolution threshold", format.minEffectiveDpi, Infinity, true],
  ] as const) {
    if (typeof number !== "number" || !Number.isFinite(number) || number < 0 || number >= limit
      || (positive && number === 0)) {
      throw new Error(`${label} is invalid${Number.isFinite(limit) ? ` (must be less than ${limit} mm)` : ""}.`);
    }
  }
  if (!Array.isArray(value.pages)) throw new Error("Album Pages must be an array.");
  validatePageCount(value.pages.length);
  const ids = new Set<string>();
  for (const page of value.pages) {
    if (!record(page, ["id", "background", "slots"]) || typeof page.id !== "string" || !page.id
      || ids.has(page.id) || page.background !== "#ffffff") {
      throw new Error("Invalid or unsupported Page content.");
    }
    validateSlots(page.slots);
    ids.add(page.id);
  }
}

export interface AlbumPorts {
  list(root: string): Promise<string[]>;
  read(root: string, name: string): Promise<string>;
  write(root: string, name: string, json: string, create: boolean): Promise<void>;
}
