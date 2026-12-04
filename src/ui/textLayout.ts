import { Text } from "konva/lib/shapes/Text";
import { pageDimensions, slotContentSizeMm, POINTS_PER_MM, TEXT_LINE_HEIGHT, type Album, type PageFormat, type TextSlot, type TextStyle } from "../core";

export function textFontStyle(style: TextStyle): string {
  return `${style.italic ? "italic " : ""}${style.bold ? "bold" : "normal"}`;
}

export function textGraphemes(text: string): string[] {
  return Array.from(new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text), ({ segment }) => segment);
}

/** Measures the Slot's text; Layouts, whose Text Slots only show placeholders, measure the placeholder instead. */
export function measureTextSlot(slot: TextSlot, format: PageFormat, measurePlaceholder = false) {
  const shown = slot.text || (measurePlaceholder ? slot.placeholder : "");
  const { widthMm, heightMm } = pageDimensions(format);
  const sideways = slot.rotation === 90 || slot.rotation === 270;
  const width = (sideways ? slot.height * heightMm : slot.width * widthMm) * POINTS_PER_MM;
  // Measure in points so line wrapping does not change with editor zoom.
  const text = new Text({
    text: shown, width, fontSize: slot.style.fontSize, fontFamily: slot.style.fontFamily,
    fontStyle: textFontStyle(slot.style),
    lineHeight: TEXT_LINE_HEIGHT,
  });
  try {
    const graphemes = textGraphemes(shown);
    const visible = graphemes.filter((segment) => !/^\s+$/u.test(segment));
    const columnWidth = visible.reduce((width, segment) => Math.max(width, text.measureSize(segment).width), slot.style.fontSize);
    const heightPoints = (sideways ? slot.width * widthMm : slot.height * heightMm) * POINTS_PER_MM;
    return {
      width,
      height: Math.max(slot.style.fontSize * TEXT_LINE_HEIGHT, text.height())
        / ((sideways ? widthMm : heightMm) * POINTS_PER_MM),
      columnWidth,
      graphemes,
      tooWide: slot.style.direction === "vertical"
        ? graphemes.length > 0 && (columnWidth > width + 0.01 || graphemes.length * slot.style.fontSize * TEXT_LINE_HEIGHT > heightPoints + 0.01)
        : graphemes.filter((segment) => segment !== "\n" && segment !== "\r\n")
          .some((segment) => text.measureSize(segment).width > width + 0.01),
    };
  } finally {
    text.destroy();
  }
}

export function fitTextSlots(album: Album, previous?: Album, measurePlaceholders = false,
  directionChange?: { pageId: string; slotId: string }): Album {
  const previousPages = new Map(previous?.pages.map((page) => [page.id, page]));
  let changed = false;
  const pages = album.pages.map((page) => {
    const oldPage = previousPages.get(page.id);
    if (oldPage === page) return page;
    const oldSlots = new Map(oldPage?.slots.map((slot) => [slot.id, slot]));
    let pageChanged = false;
    const slots = page.slots.map((original) => {
      let slot = original;
      if (slot.type !== "text") return slot;
      const old = oldSlots.get(slot.id);
      const sideways = slot.rotation === 90 || slot.rotation === 270;
      const { widthMm, heightMm } = pageDimensions(album.pageFormat);
      const switching = directionChange?.pageId === page.id && directionChange.slotId === slot.id
        && old?.type === "text" && (old.style.direction ?? "horizontal") !== (slot.style.direction ?? "horizontal");
      if (switching) {
        const content = slotContentSizeMm(album.pageFormat, old);
        slot = fitTextRectangle(slot, album.pageFormat, content.heightMm, content.widthMm);
        if (slot.style.direction === "vertical") slot.minTextHeight = content.widthMm / (sideways ? widthMm : heightMm);
        else delete slot.minTextHeight;
        pageChanged = true;
      }
      if (slot.style.direction === "vertical") {
        const shown = slot.text || (measurePlaceholders ? slot.placeholder : "");
        const dimensionMm = sideways ? widthMm : heightMm;
        const minTextHeight = slot.minTextHeight ?? (sideways ? slot.width : slot.height);
        const fitted = Math.max(1, textGraphemes(shown).length) * slot.style.fontSize * TEXT_LINE_HEIGHT / POINTS_PER_MM / dimensionMm;
        const height = Math.max(minTextHeight, fitted);
        const layout = measureTextSlot(slot, album.pageFormat, measurePlaceholders);
        const resized = fitTextRectangle(slot, album.pageFormat, layout.columnWidth / POINTS_PER_MM, height * dimensionMm);
        if (original.type === "text" && original.minTextHeight === minTextHeight
          && (["x", "y", "width", "height"] as const).every((key) => Math.abs(resized[key] - original[key]) < 1e-9)) return original;
        pageChanged = true;
        return { ...resized, minTextHeight };
      }
      const width = sideways ? slot.height * heightMm : slot.width * widthMm;
      const oldWidth = old?.type === "text"
        ? (old.rotation === 90 || old.rotation === 270 ? old.height * heightMm : old.width * widthMm) : null;
      if (old?.type === "text" && old.text === slot.text && old.placeholder === slot.placeholder && oldWidth !== null
        && Math.abs(oldWidth - width) < 1e-9 && old.style === slot.style) return slot;
      const { height } = measureTextSlot(slot, album.pageFormat, measurePlaceholders);
      const currentHeight = sideways ? slot.width : slot.height;
      if (Math.abs(height - currentHeight) < 1e-9) return slot;
      pageChanged = true;
      if (sideways) return { ...slot, width: height, x: slot.rotation === 90 ? slot.x + slot.width - height : slot.x };
      return { ...slot, height, y: slot.rotation === 180 ? slot.y + slot.height - height : slot.y };
    });
    if (!pageChanged) return page;
    changed = true;
    return { ...page, slots };
  });
  return changed ? { ...album, pages } : album;
}

function fitTextRectangle(slot: TextSlot, format: PageFormat, widthMm: number, heightMm: number): TextSlot {
  const page = pageDimensions(format);
  const sideways = slot.rotation === 90 || slot.rotation === 270;
  const width = (sideways ? heightMm : widthMm) / page.widthMm;
  const height = (sideways ? widthMm : heightMm) / page.heightMm;
  return {
    ...slot, width, height,
    x: slot.rotation === 90 || slot.rotation === 180 ? slot.x + slot.width - width : slot.x,
    y: slot.rotation === 180 || slot.rotation === 270 ? slot.y + slot.height - height : slot.y,
  };
}
