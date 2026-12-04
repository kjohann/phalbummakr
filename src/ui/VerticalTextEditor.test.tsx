// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { addTextSlot, createAlbum, POINTS_PER_MM } from "../core";
import VerticalTextEditor from "./VerticalTextEditor";

vi.mock("konva/lib/shapes/Text", () => ({
  Text: class {
    height() { return 24; }
    measureSize() { return { width: 12 }; }
    destroy() {}
  },
}));

afterEach(cleanup);

it("places the caret by grapheme in the vertical column and keeps the original text in the editor", () => {
  const album = addTextSlot(createAlbum({ name: "Test" }), "page-1");
  const original = album.pages[0].slots[0];
  if (original.type !== "text") throw new Error("Expected a Text Slot");
  const slot = { ...original, text: "A\ne\u0301B", style: { ...original.style, fontSize: 20, direction: "vertical" as const } };
  const onChange = vi.fn();
  render(<VerticalTextEditor slot={slot} value={slot.text} label="Edit Text Slot" format={album.pageFormat}
    scale={POINTS_PER_MM} width={100} height={120} disabled={false}
    onChange={onChange} onFocus={() => {}} onBlur={() => {}} onKeyDown={() => {}} />);
  const editor = screen.getByLabelText("Edit Text Slot") as HTMLTextAreaElement;
  const surface = editor.parentElement!;
  vi.spyOn(surface, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 120));
  fireEvent.mouseDown(surface, { clientX: 10, clientY: 72, button: 0 });
  fireEvent.mouseUp(window);
  expect(editor.selectionStart).toBe(4);
  fireEvent.keyDown(editor, { key: "ArrowUp" });
  expect(editor.selectionStart).toBe(2);
  fireEvent.change(editor, { target: { value: "A\néB!" } });
  expect(onChange).toHaveBeenCalledWith("A\néB!");
});

it("selects visible positions across spaces and line breaks with the pointer", () => {
  const album = addTextSlot(createAlbum({ name: "Test" }), "page-1");
  const original = album.pages[0].slots[0];
  if (original.type !== "text") throw new Error("Expected a Text Slot");
  const slot = { ...original, text: "A \nBC", style: { ...original.style, fontSize: 20, direction: "vertical" as const } };
  render(<VerticalTextEditor slot={slot} value={slot.text} label="Edit Text Slot" format={album.pageFormat}
    scale={POINTS_PER_MM} width={100} height={120} disabled={false}
    onChange={() => {}} onFocus={() => {}} onBlur={() => {}} onKeyDown={() => {}} />);
  const editor = screen.getByLabelText("Edit Text Slot") as HTMLTextAreaElement;
  const surface = editor.parentElement!;
  vi.spyOn(surface, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 120));
  fireEvent.mouseDown(surface, { clientX: 10, clientY: 24, button: 0 });
  fireEvent.mouseMove(window, { clientX: 10, clientY: 96 });
  fireEvent.mouseUp(window);
  expect(editor.value.slice(editor.selectionStart, editor.selectionEnd)).toBe(" \nB");
});

it("keeps the caret visible at the Slot's bottom when text overflows", () => {
  const album = addTextSlot(createAlbum({ name: "Test" }), "page-1");
  const original = album.pages[0].slots[0];
  if (original.type !== "text") throw new Error("Expected a Text Slot");
  const slot = { ...original, text: "ABC", style: { ...original.style, fontSize: 20, direction: "vertical" as const } };
  const { container } = render(<VerticalTextEditor slot={slot} value={slot.text} label="Edit Text Slot" format={album.pageFormat}
    scale={POINTS_PER_MM} width={100} height={48} disabled={false}
    onChange={() => {}} onFocus={() => {}} onBlur={() => {}} onKeyDown={() => {}} />);
  const editor = screen.getByLabelText("Edit Text Slot") as HTMLTextAreaElement;
  expect(container.querySelector(".vertical-text-caret")).not.toBeNull();
  editor.setSelectionRange(3, 3);
  fireEvent.focus(editor);
  expect(container.querySelector<HTMLElement>(".vertical-text-caret")?.style.top).toBe("47px");
});
