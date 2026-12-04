import { expect, it } from "vitest";
import { adjustPageBoundary, createAlbum, deserializeAlbum, duplicatePage, pageDimensions, scaleAlbum, serializeAlbum } from "./album";
import { addPhotoSlot, addTextSlot, deleteSlot, duplicateSlot, moveSlot, pasteSlot, placePhoto, resizeSlot, rotateSlot, setSlotPlaceholder, setSlotText, setTextStyle } from "./slots";

it("adds, edits, moves, resizes, saves and deletes a Text Slot", () => {
  const original = createAlbum({ name: "Test", pageCount: 2 });
  let album = addTextSlot(original, "page-1");
  album = setSlotText(album, "page-1", "slot-1", "A caption\non two lines");
  album = setTextStyle(album, "page-1", "slot-1", {
    fontFamily: "Arial", fontSize: 24, color: "#123456", bold: true, italic: true, underline: false, align: "center",
  });

  album = moveSlot(album, "page-1", "slot-1", 0.1, 0.2);
  album = resizeSlot(album, "page-1", "slot-1", 0.5, 0.25);
  const saved = deserializeAlbum(serializeAlbum(album));
  expect(saved.pages[0].slots[0]).toMatchObject({
    type: "text", x: 0.1, y: 0.2, width: 0.5,
    text: "A caption\non two lines",
    style: { fontFamily: "Arial", fontSize: 24, color: "#123456", bold: true, italic: true, align: "center" },
  });

  expect(deleteSlot(saved, "page-1", "slot-1").pages[0].slots).toEqual([]);
  expect(original.pages[0].slots).toEqual([]);
});

it("duplicates Page text independently and rejects invalid text styles and Photo placement in a Text Slot", () => {
  let album = addTextSlot(createAlbum({ name: "Test", pageCount: 2 }), "page-1");
  album = setSlotText(album, "page-1", "slot-1", "Caption");
  album = addPhotoSlot(album, "page-1");
  const copy = setSlotText(duplicatePage(album, "page-1"), "page-4", "slot-1", "Changed");
  expect(copy.pages[0].slots[0]).toMatchObject({ text: "Caption" });
  expect(copy.pages[2].slots[0]).toMatchObject({ text: "Changed" });
  expect(() => placePhoto(album, "page-1", "slot-1", { path: "a.jpg", width: 100, height: 100, orientation: 1 }))
    .toThrow(/Photo Slot/);
  const json = JSON.parse(serializeAlbum(album));
  for (const style of [
    { fontSize: 0 }, { fontSize: -2 }, { color: "red" }, { fontFamily: "" },
    { align: "justify" }, { bold: "true" }, { italic: null }, { underline: "true" },
  ]) {
    const invalid = structuredClone(json);
    Object.assign(invalid.pages[0].slots[0].style, style);
    expect(() => deserializeAlbum(JSON.stringify(invalid))).toThrow(/Text Slot style/);
  }
  expect(deserializeAlbum(serializeAlbum(album))).toEqual(album);
});

it("gives new Text Slots the default placeholder, keeps edited placeholders and defaults it in older Albums", () => {
  let album = addTextSlot(createAlbum({ name: "Test", pageCount: 2 }), "page-1");
  expect(album.pages[0].slots[0]).toMatchObject({ text: "", placeholder: "Text" });
  album = setSlotPlaceholder(album, "page-1", "slot-1", "Who is this?");
  expect(deserializeAlbum(serializeAlbum(album)).pages[0].slots[0]).toMatchObject({ placeholder: "Who is this?" });
  const legacy = JSON.parse(serializeAlbum(album));
  delete legacy.pages[0].slots[0].placeholder;
  expect(deserializeAlbum(JSON.stringify(legacy)).pages[0].slots[0]).toMatchObject({ placeholder: "Text" });
  legacy.pages[0].slots[0].placeholder = 42;
  expect(() => deserializeAlbum(JSON.stringify(legacy))).toThrow();
});

it("defaults legacy Text Slot underline to off and persists explicit underline", () => {
  const album = addTextSlot(createAlbum({ name: "Test", pageCount: 2 }), "page-1");
  const legacy = JSON.parse(serializeAlbum(album));
  delete legacy.pages[0].slots[0].style.underline;
  const loaded = deserializeAlbum(JSON.stringify(legacy));
  expect(loaded.pages[0].slots[0]).toMatchObject({ style: { underline: false } });
  const slot = loaded.pages[0].slots[0];
  if (slot.type !== "text") throw new Error("Expected a Text Slot");
  const underlined = setTextStyle(loaded, "page-1", "slot-1", { ...slot.style, underline: true });
  expect(deserializeAlbum(serializeAlbum(underlined)).pages[0].slots[0]).toMatchObject({ style: { underline: true } });
});

it("preserves Text direction and text when saving an Album, while older Albums remain horizontal", () => {
  let album = addTextSlot(createAlbum({ name: "Test", pageCount: 2 }), "page-1");
  const slot = album.pages[0].slots[0];
  if (slot.type !== "text") throw new Error("Expected a Text Slot");
  expect(slot.style.direction).toBe("horizontal");
  album = setSlotText(album, "page-1", slot.id, "2026!\nFamily");
  album = setTextStyle(album, "page-1", slot.id, { ...slot.style, direction: "vertical" });
  const saved = deserializeAlbum(serializeAlbum(album));
  expect(saved.pages[0].slots[0]).toMatchObject({ text: "2026!\nFamily", style: { direction: "vertical" } });
  const legacy = JSON.parse(serializeAlbum(album));
  delete legacy.pages[0].slots[0].style.direction;
  expect(deserializeAlbum(JSON.stringify(legacy)).pages[0].slots[0]).toMatchObject({ style: { direction: "horizontal" } });
  legacy.pages[0].slots[0].style.direction = "diagonal";
  expect(() => deserializeAlbum(JSON.stringify(legacy))).toThrow(/Text Slot style/);
});

it("keeps vertical direction and original text in duplicated and pasted Text Slots", () => {
  let album = addTextSlot(createAlbum({ name: "Test", pageCount: 2 }), "page-1");
  const slot = album.pages[0].slots[0];
  if (slot.type !== "text") throw new Error("Expected a Text Slot");
  album = setTextStyle(setSlotText(album, "page-1", slot.id, "A \nB"), "page-1", slot.id,
    { ...slot.style, direction: "vertical" });
  album = resizeSlot(album, "page-1", slot.id, slot.width, 0.5);
  album = duplicateSlot(album, "page-1", slot.id);
  album = pasteSlot(album, "page-2", album.pages[0].slots[0]);
  expect(album.pages[0].slots[1]).toMatchObject({ text: "A \nB", minTextHeight: 0.5, style: { direction: "vertical" } });
  expect(album.pages[1].slots[0]).toMatchObject({ text: "A \nB", minTextHeight: 0.5, style: { direction: "vertical" } });
});

it.each([0, 90, 180, 270])("resizes only the vertical writing extent at %i degrees and remembers its minimum", (rotation) => {
  let album = addTextSlot(createAlbum({ name: "Test", pageCount: 2 }), "page-1");
  const slot = album.pages[0].slots[0];
  if (slot.type !== "text") throw new Error("Expected a Text Slot");
  album = setTextStyle(album, "page-1", slot.id, { ...slot.style, direction: "vertical" });
  for (let turn = 0; turn < rotation; turn += 90) album = rotateSlot(album, "page-1", slot.id, 90);
  const before = album.pages[0].slots[0];
  const resized = resizeSlot(album, "page-1", slot.id, before.width + 0.1, before.height + 0.1).pages[0].slots[0];
  const sideways = rotation === 90 || rotation === 270;
  expect(resized.width).toBeCloseTo(before.width + (sideways ? 0.1 : 0));
  expect(resized.height).toBeCloseTo(before.height + (sideways ? 0 : 0.1));
  expect(resized).toMatchObject({ minTextHeight: sideways ? resized.width : resized.height });
});

it("preserves the physical vertical minimum through rotation, boundary changes and proportional scaling", () => {
  let album = addTextSlot(createAlbum({ name: "Test", pageCount: 2 }), "page-1");
  const slot = album.pages[0].slots[0];
  if (slot.type !== "text") throw new Error("Expected a Text Slot");
  album = setTextStyle(album, "page-1", slot.id, { ...slot.style, direction: "vertical" });
  album = resizeSlot(album, "page-1", slot.id, slot.width, 0.4);
  album = rotateSlot(album, "page-1", slot.id, 90);
  album = adjustPageBoundary(album, { widthMm: 330, heightMm: 240 });
  album = deserializeAlbum(serializeAlbum(scaleAlbum(album, 2)));
  const saved = album.pages[0].slots[0];
  if (saved.type !== "text" || saved.minTextHeight === undefined) throw new Error("Expected a vertical height minimum");
  expect(saved.minTextHeight * pageDimensions(album.pageFormat).widthMm).toBeCloseTo(168);
});

it("persists fitted Text Slot height beyond the Page and resizes only its width", () => {
  const json = JSON.parse(serializeAlbum(addTextSlot(createAlbum({ name: "Test", pageCount: 2 }), "page-1")));
  json.pages[0].slots[0].height = 0.8;
  let album = deserializeAlbum(JSON.stringify(json));
  album = moveSlot(album, "page-1", "slot-1", 0.1, 0.6);
  album = resizeSlot(album, "page-1", "slot-1", 0.5, 0.02);
  expect(deserializeAlbum(serializeAlbum(album)).pages[0].slots[0]).toMatchObject({
    x: 0.1, y: 0.6, width: 0.5, height: 0.8,
  });
  json.pages[0].slots[0].height = 0;
  expect(() => deserializeAlbum(JSON.stringify(json))).toThrow(/slot/i);
});
