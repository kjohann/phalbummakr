// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { addTextSlot, createAlbum, POINTS_PER_MM } from "../core";
import { TextContent } from "./pageCanvas";

vi.mock("react-konva", () => ({
  Group: ({ children }: { children: React.ReactNode }) => <div data-testid="text-group">{children}</div>,
  Text: ({ text, x, y }: { text: string; x: number; y: number }) =>
    <span data-testid="character" data-x={x} data-y={y}>{text}</span>,
  Rect: () => null,
  Image: () => null,
}));

vi.mock("konva/lib/shapes/Text", () => ({
  Text: class {
    height() { return 24; }
    measureSize() { return { width: 12 }; }
    destroy() {}
  },
}));

afterEach(cleanup);

it("renders one upright position per grapheme, space and line break and warns when the column is too tall", () => {
  const album = addTextSlot(createAlbum({ name: "Test" }), "page-1");
  const original = album.pages[0].slots[0];
  if (original.type !== "text") throw new Error("Expected a Text Slot");
  const slot = {
    ...original, width: 100 / (297 * POINTS_PER_MM), height: 100 / (210 * POINTS_PER_MM),
    text: "A  2026!\ne\u0301👨‍👩‍👧‍👦", style: { ...original.style, fontSize: 20, direction: "vertical" as const },
  };
  const onOverflow = vi.fn();
  render(<TextContent slot={slot} id={slot.id} rect={{ x: 0, y: 0, width: 100, height: 100 }}
    scale={POINTS_PER_MM} format={album.pageFormat} hidden={false} showPlaceholder={false} onOverflow={onOverflow} />);
  const cells = within(screen.getByTestId("text-group")).getAllByTestId("character");
  expect(cells.map((cell) => cell.textContent)).toEqual(["A", "", "", "2", "0", "2", "6", "!", "", "e\u0301", "👨‍👩‍👧‍👦"]);
  expect(cells.map((cell) => Number(cell.dataset.y))).toEqual([0, 24, 48, 72, 96, 120, 144, 168, 192, 216, 240]);
  expect(onOverflow).toHaveBeenLastCalledWith(slot.id, true);
});

it.each([["left", 0], ["center", 40], ["right", 80]] as const)(
  "positions the vertical column using %s alignment", (align, x) => {
    const album = addTextSlot(createAlbum({ name: "Test" }), "page-1");
    const original = album.pages[0].slots[0];
    if (original.type !== "text") throw new Error("Expected a Text Slot");
    const slot = {
      ...original, width: 100 / (297 * POINTS_PER_MM), height: 100 / (210 * POINTS_PER_MM), text: "AB",
      style: { ...original.style, fontSize: 20, align, direction: "vertical" as const },
    };
    const onOverflow = vi.fn();
    render(<TextContent slot={slot} id={slot.id} rect={{ x: 0, y: 0, width: 100, height: 100 }}
      scale={POINTS_PER_MM} format={album.pageFormat} hidden={false} showPlaceholder={false} onOverflow={onOverflow} />);
    screen.getAllByTestId("character").forEach((cell) => expect(Number(cell.dataset.x)).toBeCloseTo(x));
    expect(onOverflow).toHaveBeenLastCalledWith(slot.id, false);
  },
);

it("does not render a vertical placeholder in Page Export", () => {
  const album = addTextSlot(createAlbum({ name: "Test" }), "page-1");
  const original = album.pages[0].slots[0];
  if (original.type !== "text") throw new Error("Expected a Text Slot");
  const slot = { ...original, style: { ...original.style, direction: "vertical" as const } };
  render(<TextContent slot={slot} id={slot.id} rect={{ x: 0, y: 0, width: 100, height: 100 }}
    scale={POINTS_PER_MM} format={album.pageFormat} hidden={false} showPlaceholder={false} onOverflow={() => {}} />);
  expect(screen.queryAllByTestId("character")).toHaveLength(0);
});

it("flags a vertical column wider than its Slot", () => {
  const album = addTextSlot(createAlbum({ name: "Test" }), "page-1");
  const original = album.pages[0].slots[0];
  if (original.type !== "text") throw new Error("Expected a Text Slot");
  const slot = {
    ...original, width: 10 / (297 * POINTS_PER_MM), height: 100 / (210 * POINTS_PER_MM),
    text: "A", style: { ...original.style, fontSize: 20, direction: "vertical" as const },
  };
  const onOverflow = vi.fn();
  render(<TextContent slot={slot} id={slot.id} rect={{ x: 0, y: 0, width: 10, height: 100 }}
    scale={POINTS_PER_MM} format={album.pageFormat} hidden={false} showPlaceholder={false} onOverflow={onOverflow} />);
  expect(onOverflow).toHaveBeenLastCalledWith(slot.id, true);
});
