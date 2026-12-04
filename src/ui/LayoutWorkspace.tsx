import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent } from "react";
import { createPortal } from "react-dom";
import { Group, Layer, Rect, Stage } from "react-konva";
import {
  addPhotoSlot, addTextSlot, createGridLayout, deleteLayout, deleteSlot, duplicateLayout, madeForOtherAspectRatio, newLayout, pageAspectRatio, pageDimensions,
  canRedo, canUndo, emptyHistory, endGroup, recordChange, rotateSlot, setLayoutSlots, setSlotPlaceholder, setTextStyle, slotResizeEdges, stepHistory,
  POINTS_PER_MM, TEXT_LINE_HEIGHT, type Album, type Layout, type PageFormat, type ResizeHandle, type Slot, type HistoryDirection, type TextStyle, type UndoHistory,
} from "../core";
import LayoutLibraryPane from "./LayoutLibraryPane";
import GridLayoutDialog from "./GridLayoutDialog";
import ModalDialog from "./ModalDialog";
import { historyShortcut } from "./historyShortcut";
import { applySlotDrag, formatMargins, LayerPage, SlotResizeHandles, SnapGuides, TextContent, type SlotDrag } from "./pageCanvas";
import { PhotoSlotTools, SlotActions } from "./SlotTools";
import { useSlotShortcuts } from "./slotShortcuts";
import { tauriFontPorts, type FontPorts } from "./tauriFontPorts";
import { fitTextSlots } from "./textLayout";
import TextSlotTools from "./TextSlotTools";
import VerticalTextEditor from "./VerticalTextEditor";
import type { LayoutLibraryState } from "./useLayoutLibrary";
import { useSlotNudging } from "./useSlotNudging";

export type LayoutCommandName = "new-layout" | "make-grid-layout" | "duplicate-layout" | "delete-layout" | "add-photo-slot" | "add-text-slot" | "undo" | "redo";

/** A command bar command for Layout mode; `serial` makes repeated commands distinct. */
export interface LayoutCommand {
  name: LayoutCommandName;
  serial: number;
}

/** What the command bar needs to know to offer Layout commands. */
export interface LayoutBarState {
  editable: boolean;
  layoutSelected: boolean;
  slotSelected: boolean;
  /** Whether the selected Layout's own history can step back or forward. */
  canUndo: boolean;
  canRedo: boolean;
}

/** How Layout mode and the command bar talk to each other. */
export interface LayoutBarLink {
  command?: LayoutCommand;
  /** Where the selected Slot's tools render: the middle of the command bar. */
  toolsHost?: HTMLElement | null;
  onStateChange?: (state: LayoutBarState) => void;
}

interface Props {
  /** The open Album's Page Format: the canvas uses its aspect ratio, Bleed and Safe Zone. */
  format: PageFormat;
  /** The Layout Library, shared with Album mode. */
  layouts: LayoutLibraryState;
  fontPorts?: FontPorts;
  /** Where the Layout Library is listed: the Side pane. */
  paneHost: HTMLElement | null;
  /** False while another mode is shown; the hidden workspace then leaves keyboard shortcuts and the bar alone. */
  active: boolean;
  bar?: LayoutBarLink;
}

const LAYOUT_PAGE = "layout";

/** Edits a Layout through the same Slot operations as a Page, as a one-Page Album. */
function layoutAlbum(layout: Layout, format: PageFormat): Album {
  return { schemaVersion: 2, title: "", pageFormat: format, pages: [{ id: LAYOUT_PAGE, background: "#ffffff", slots: layout.slots }] };
}

export default function LayoutWorkspace({ format, layouts, fontPorts = tauriFontPorts, paneHost, active, bar = {} }: Props) {
  const { command, toolsHost, onStateChange } = bar;
  const { library, disabled, error, change: changeLibrary } = layouts;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  /** The Text Slot whose placeholder is being edited. */
  const [editingPlaceholder, setEditingPlaceholder] = useState<string | null>(null);
  const [layoutDeleteTarget, setLayoutDeleteTarget] = useState<string | null>(null);
  const [gridDialogOpen, setGridDialogOpen] = useState(false);
  // Each Layout's own undo history, for the session.
  const histories = useRef(new Map<string, UndoHistory<Layout>>());
  const [, setHistoryVersion] = useState(0);
  const [canvasMenu, setCanvasMenu] = useState<{ x: number; y: number } & (
    { kind: "page"; centre: { x: number; y: number } } | { kind: "slot"; slotId: string }
  ) | null>(null);
  const [fonts, setFonts] = useState<string[] | null>(null);
  const [fontError, setFontError] = useState<string | null>(null);
  const [fontRetry, setFontRetry] = useState(0);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [slotDrag, setSlotDrag] = useState<SlotDrag | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const stopSlotDrag = useRef<(() => void) | null>(null);
  const handledCommand = useRef(command?.serial);
  // Layout mode opens on the first Layout, once the Layout Library is loaded.
  const [selectionStarted, setSelectionStarted] = useState(false);
  if (library && !selectionStarted) {
    setSelectionStarted(true);
    setSelectedId(library.layouts[0]?.id ?? null);
  }

  /** Selecting another Slot, or none, ends editing a placeholder. */
  function selectSlot(slotId: string | null) {
    if (slotId !== selectedSlotId) setEditingPlaceholder(null);
    setSelectedSlotId(slotId);
  }

  const layoutIndex = library?.layouts.findIndex((layout) => layout.id === selectedId) ?? -1;
  const layout = layoutIndex >= 0 ? library!.layouts[layoutIndex] : null;
  const savedAlbum = useMemo(() => layout ? layoutAlbum(layout, format) : null, [layout, format]);

  const dimensions = pageDimensions(format);
  const { bleedMm, safeZoneMm } = format;
  const fullWidth = dimensions.widthMm + 2 * bleedMm.x;
  const fullHeight = dimensions.heightMm + 2 * bleedMm.y;
  const scale = Math.max(0, Math.min((viewport.width - 48) / fullWidth, (viewport.height - 48) / fullHeight));
  const pageWidth = fullWidth * scale;
  const pageHeight = fullHeight * scale;
  const originX = (viewport.width - pageWidth) / 2;
  const originY = (viewport.height - pageHeight) / 2;
  const trimLeft = originX + bleedMm.x * scale;
  const trimTop = originY + bleedMm.y * scale;
  const trimWidth = dimensions.widthMm * scale;
  const trimHeight = dimensions.heightMm * scale;
  const dragPreview = slotDrag && savedAlbum && scale > 0 ? applySlotDrag(savedAlbum, slotDrag, trimWidth, trimHeight, true) : null;
  const slots = (dragPreview?.album ?? savedAlbum)?.pages[0].slots ?? [];
  const selectedSlot = slots.find((slot) => slot.id === selectedSlotId) ?? null;
  const nudging = useSlotNudging({
    active: active && !slotDrag && !editingPlaceholder && !canvasMenu && !layoutDeleteTarget && !gridDialogOpen,
    enabled: !disabled,
    pageId: LAYOUT_PAGE, slotIds: selectedSlot ? [selectedSlot.id] : [], change: changeLayout, endGroup: endChangeGroup,
  });

  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      setViewport({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => () => { stopSlotDrag.current?.(); }, []);

  useEffect(() => {
    if (!active || (disabled && slotDrag?.duplicate)) stopSlotDrag.current?.();
  }, [active, disabled, slotDrag?.duplicate]);

  useEffect(() => {
    if (selectedSlot?.type !== "text" || fonts !== null) return;
    let current = true;
    fontPorts.list().then((names) => {
      if (current) {
        setFonts(names);
        setFontError(null);
      }
    }).catch((cause: unknown) => {
      if (current) setFontError(`Could not list system fonts: ${String(cause)}`);
    });
    return () => { current = false; };
  }, [selectedSlot?.type, fontPorts, fonts, fontRetry]);

  const editable = !disabled;
  const layoutSelected = layout !== null;
  const slotSelected = selectedSlot !== null;
  const selectedHistory = (layout && histories.current.get(layout.id)) || emptyHistory<Layout>();
  const undoable = canUndo(selectedHistory);
  const redoable = canRedo(selectedHistory);
  useEffect(() => {
    onStateChange?.({ editable, layoutSelected, slotSelected, canUndo: undoable, canRedo: redoable });
  }, [editable, layoutSelected, slotSelected, undoable, redoable, onStateChange]);
  useEffect(() => () => onStateChange?.({ editable: false, layoutSelected: false, slotSelected: false, canUndo: false, canRedo: false }), [onStateChange]);

  function setHistory(id: string, history: UndoHistory<Layout>) {
    histories.current.set(id, history);
    setHistoryVersion((version) => version + 1);
  }

  /** Applies a change to the selected Layout as one undo step; consecutive changes in the same `group` share a step. */
  function changeLayout(update: (album: Album) => Album, group?: string, directionChange?: { pageId: string; slotId: string }) {
    if (!group?.startsWith("nudge:")) nudging.finish();
    const id = selectedId;
    if (!id) return;
    let previous: Layout | undefined;
    let changed = false;
    const applied = changeLibrary((current) => {
      const target = current.layouts.find((item) => item.id === id);
      if (!target) throw new Error("Layout not found in the Layout Library.");
      previous = target;
      const before = layoutAlbum(target, format);
      const after = update(before);
      if (after === before) return current;
      changed = true;
      return setLayoutSlots(current, id, fitTextSlots(after, before, true, directionChange).pages[0].slots, pageAspectRatio(format));
    });
    if (applied && previous && changed) setHistory(id, recordChange(histories.current.get(id) ?? emptyHistory(), previous, group));
  }

  function endChangeGroup() {
    const history = selectedId ? histories.current.get(selectedId) : undefined;
    if (selectedId && history?.group !== undefined) setHistory(selectedId, endGroup(history));
  }

  function undoOrRedo(direction: HistoryDirection) {
    nudging.finish();
    const id = selectedId;
    const history = id ? histories.current.get(id) : undefined;
    if (!id || !history || disabled || !(direction === "undo" ? canUndo(history) : canRedo(history))) return;
    stopSlotDrag.current?.();
    let next: UndoHistory<Layout> | undefined;
    const applied = changeLibrary((current) => {
      const present = current.layouts.find((item) => item.id === id);
      const result = present && stepHistory(history, present, direction);
      if (!result) throw new Error("The Layout is no longer in the Layout Library.");
      next = result.history;
      return { ...current, layouts: current.layouts.map((item) => item.id === id ? result.state : item) };
    });
    if (applied && next) setHistory(id, next);
  }

  function selectLayout(id: string | null) {
    stopSlotDrag.current?.();
    setSelectedId(id);
    selectSlot(null);
    setCanvasMenu(null);
  }

  function addSlot(type: "photo" | "text", centre?: { x: number; y: number }) {
    if (disabled || !savedAlbum) return;
    const add = type === "photo" ? addPhotoSlot : addTextSlot;
    const added = add(savedAlbum, LAYOUT_PAGE, centre).pages[0].slots.at(-1)!;
    changeLayout((current) => add(current, LAYOUT_PAGE, centre));
    selectSlot(added.id);
  }

  function removeSlot(slotId: string) {
    selectSlot(null);
    changeLayout((current) => deleteSlot(current, LAYOUT_PAGE, slotId));
  }

  function deleteSlotAt(slotId = selectedSlot?.id) {
    if (!slotId || disabled) return;
    removeSlot(slotId);
  }

  function confirmDeleteLayout() {
    const id = layoutDeleteTarget;
    const current = library;
    setLayoutDeleteTarget(null);
    if (!id || !current) return;
    const index = current.layouts.findIndex((item) => item.id === id);
    if (!changeLibrary((latest) => deleteLayout(latest, id))) return;
    histories.current.delete(id);
    const remaining = current.layouts.filter((item) => item.id !== id);
    selectLayout(remaining[Math.min(index, remaining.length - 1)]?.id ?? null);
  }

  function rotateSelectedSlot(turn: 90 | -90) {
    if (!selectedSlot || disabled) return;
    const slotId = selectedSlot.id;
    changeLayout((current) => rotateSlot(current, LAYOUT_PAGE, slotId, turn));
  }

  function changeTextStyle(style: Partial<TextStyle>) {
    if (selectedSlot?.type !== "text") return;
    const slotId = selectedSlot.id;
    // The colour picker reports every colour it passes; they form one step until the colour is chosen.
    const group = Object.keys(style).join() === "color" ? `colour:${slotId}` : undefined;
    changeLayout((current) => {
      const slot = current.pages[0].slots.find((item) => item.id === slotId);
      if (slot?.type !== "text") throw new Error("Text Slot not found in Layout.");
      return setTextStyle(current, LAYOUT_PAGE, slotId, { ...slot.style, ...style });
    }, group, style.direction !== undefined ? { pageId: LAYOUT_PAGE, slotId } : undefined);
  }

  function toggleTextShortcut(event: ReactKeyboardEvent, slot: Slot): boolean {
    if (slot.type !== "text" || disabled || event.altKey || (!event.ctrlKey && !event.metaKey)) return false;
    const key = event.key.toLowerCase();
    if (key !== "b" && key !== "i" && key !== "u") return false;
    event.preventDefault();
    event.stopPropagation();
    selectSlot(slot.id);
    const property = key === "b" ? "bold" : key === "i" ? "italic" : "underline";
    changeLayout((current) => {
      const currentSlot = current.pages[0].slots.find((item) => item.id === slot.id);
      if (currentSlot?.type !== "text") throw new Error("Text Slot not found in Layout.");
      return setTextStyle(current, LAYOUT_PAGE, slot.id, { ...currentSlot.style, [property]: !currentSlot.style[property] });
    });
    return true;
  }

  function startSlotDrag(event: ReactMouseEvent, slotId: string, kind: SlotDrag["kind"], handle?: ResizeHandle) {
    if (event.button !== 0) return;
    event.stopPropagation();
    selectSlot(slotId);
    if (disabled || !savedAlbum) return;
    event.preventDefault();
    if (event.currentTarget instanceof HTMLElement && event.currentTarget.classList.contains("slot-overlay")) {
      event.currentTarget.focus({ preventScroll: true });
    }
    stopSlotDrag.current?.();
    const baseAlbum = savedAlbum;
    const slot = slots.find((item) => item.id === slotId);
    const startX = event.clientX;
    const startY = event.clientY;
    const edges = kind === "resize" && slot ? slotResizeEdges(slot, handle ?? "se") : null;
    const duplicate = kind === "move" && event.altKey;
    let latest: SlotDrag = { pageId: LAYOUT_PAGE, slotId, kind, dx: 0, dy: 0, bypass: event.ctrlKey, duplicate, handle };
    const offset = (moved: MouseEvent): SlotDrag => ({
      pageId: LAYOUT_PAGE, slotId, kind, dx: edges?.x === 0 ? 0 : moved.clientX - startX,
      dy: edges?.y === 0 ? 0 : moved.clientY - startY,
      bypass: moved.ctrlKey, duplicate, handle,
    });
    const move = (moved: MouseEvent) => {
      latest = offset(moved);
      setSlotDrag(latest.dx !== 0 || latest.dy !== 0 ? latest : null);
    };
    const modifier = (pressed: KeyboardEvent) => {
      if (pressed.key !== "Control") return;
      if (pressed.type === "keydown") pressed.preventDefault();
      latest = { ...latest, bypass: pressed.type === "keydown" };
      if (latest.dx !== 0 || latest.dy !== 0) setSlotDrag(latest);
    };
    const finish = (drag: SlotDrag) => {
      stop();
      if (drag.dx !== 0 || drag.dy !== 0) {
        const result = applySlotDrag(baseAlbum, drag, trimWidth, trimHeight, true).album;
        changeLayout((current) => applySlotDrag(current, drag, trimWidth, trimHeight, true).album);
        if (duplicate) selectSlot(result.pages[0].slots.at(-1)!.id);
      }
    };
    const up = (released: MouseEvent) => finish(offset(released));
    const blur = () => duplicate ? stop() : finish(latest);
    const cancel = (pressed: KeyboardEvent) => { if (pressed.key === "Escape") { pressed.preventDefault(); stop(); } };
    const stop = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      window.removeEventListener("keydown", modifier);
      window.removeEventListener("keyup", modifier);
      window.removeEventListener("blur", blur);
      window.removeEventListener("keydown", cancel);
      window.removeEventListener("pointercancel", stop);
      stopSlotDrag.current = null;
      setSlotDrag(null);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    window.addEventListener("keydown", modifier);
    window.addEventListener("keyup", modifier);
    window.addEventListener("blur", blur);
    window.addEventListener("keydown", cancel);
    window.addEventListener("pointercancel", stop);
    stopSlotDrag.current = stop;
  }

  useEffect(() => {
    if (!command || handledCommand.current === command.serial) return;
    handledCommand.current = command.serial;
    const current = library;
    if (!current || disabled) return;
    if (command.name === "new-layout") {
      const created = newLayout(current, pageAspectRatio(format));
      if (changeLibrary(() => created.library)) selectLayout(created.id);
    } else if (command.name === "make-grid-layout") {
      setGridDialogOpen(true);
    } else if (command.name === "duplicate-layout" && layout) {
      const copy = duplicateLayout(current, layout.id);
      if (changeLibrary(() => copy.library)) selectLayout(copy.id);
    } else if (command.name === "delete-layout" && layout) {
      setLayoutDeleteTarget(layout.id);
    } else if (command.name === "add-photo-slot") addSlot("photo");
    else if (command.name === "add-text-slot") addSlot("text");
    else if (command.name === "undo" || command.name === "redo") undoOrRedo(command.name);
  });

  useSlotShortcuts(active, selectedSlot && !disabled ? { delete: () => deleteSlotAt(), rotate: rotateSelectedSlot } : {});

  useEffect(() => {
    if (!canvasMenu) return;
    const close = () => setCanvasMenu(null);
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    window.addEventListener("click", close);
    window.addEventListener("keydown", escape);
    return () => { window.removeEventListener("click", close); window.removeEventListener("keydown", escape); };
  }, [canvasMenu]);

  const pane = (
    <LayoutLibraryPane layouts={layouts} format={format} selectedId={selectedId}
      emptyText="No Layouts yet. Use New Layout in the command bar." onClick={(item) => selectLayout(item.id)} />
  );

  return (
    <section className="workspace layout-workspace" aria-label="Layouts">
      {paneHost && createPortal(pane, paneHost)}
      {error && <p className="error-banner" role="alert">{error}</p>}
      {layouts.saveStatus === "error" && (
        <button type="button" className="button-quiet" onClick={layouts.retrySave}>Retry save</button>
      )}
      {layout && madeForOtherAspectRatio(layout, format) && (
        <p className="usage-warning" role="status">This Layout was made for Pages with a different aspect ratio.</p>
      )}
      <section className="album-editor layout-editor" aria-label="Layout canvas">
        <div className="canvas-viewport" ref={viewportRef} role="group" aria-label="Layout editor">
          {!layout && library && <p className="photo-empty layout-empty">Select a Layout, or create one with New Layout.</p>}
          {layout && viewport.width > 0 && viewport.height > 0 && scale > 0 && (
            <Stage width={viewport.width} height={viewport.height}>
              <Layer>
                <LayerPage x={originX} y={originY} width={pageWidth} height={pageHeight}
                  bleed={{ x: bleedMm.x * scale, y: bleedMm.y * scale }} safeZone={{ x: safeZoneMm.x * scale, y: safeZoneMm.y * scale }}>
                  {slots.map((slot) => {
                    const rect = { x: trimLeft + slot.x * trimWidth, y: trimTop + slot.y * trimHeight, width: slot.width * trimWidth, height: slot.height * trimHeight };
                    const sideways = slot.rotation === 90 || slot.rotation === 270;
                    const local = { x: 0, y: 0, width: sideways ? rect.height : rect.width, height: sideways ? rect.width : rect.height };
                    return (
                      <Group key={slot.id} x={rect.x + rect.width / 2} y={rect.y + rect.height / 2}
                        offsetX={local.width / 2} offsetY={local.height / 2} rotation={slot.rotation ?? 0}>
                        {slot.type === "text"
                          ? <TextContent slot={slot} id={slot.id} rect={local} scale={scale} format={format}
                            hidden={editingPlaceholder === slot.id && slot.style.direction !== "vertical"} showPlaceholder onOverflow={ignoreOverflow} />
                          : <Rect {...local} fill="#e8ebe6" stroke="#9aa49c" strokeWidth={1} dash={[4, 3]} />}
                      </Group>
                    );
                  })}
                </LayerPage>
              </Layer>
            </Stage>
          )}
          {layout && scale > 0 && <button type="button" className="canvas-page-hit" aria-label="Layout Page"
            style={{ left: originX, top: originY, width: pageWidth, height: pageHeight }}
            onClick={() => selectSlot(null)}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              selectSlot(null);
              if (disabled) return;
              const bounds = event.currentTarget.getBoundingClientRect();
              setCanvasMenu({
                x: event.clientX, y: event.clientY, kind: "page",
                centre: {
                  x: (event.clientX - bounds.left - bleedMm.x * scale) / trimWidth,
                  y: (event.clientY - bounds.top - bleedMm.y * scale) / trimHeight,
                },
              });
            }} />}
          {layout && scale > 0 && slots.map((slot, index) => {
            const name = `${slot.type === "photo" ? "Photo" : "Text"} Slot ${index + 1}`;
            return (
              <div key={slot.id} className="slot-overlay" role="button" tabIndex={0} aria-label={name}
                aria-pressed={slot.id === selectedSlot?.id}
                style={{ left: trimLeft + slot.x * trimWidth, top: trimTop + slot.y * trimHeight, width: slot.width * trimWidth, height: slot.height * trimHeight }}
                onMouseDown={(event) => startSlotDrag(event, slot.id, "move")}
                onClick={(event) => { event.stopPropagation(); selectSlot(slot.id); }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  selectSlot(slot.id);
                  if (!disabled) setCanvasMenu({ x: event.clientX, y: event.clientY, kind: "slot", slotId: slot.id });
                }}
                title={slot.type === "text" ? "Double-click to edit the placeholder" : undefined}
                onDoubleClick={() => { if (!disabled && slot.type === "text") setEditingPlaceholder(slot.id); }}
                onKeyDown={(event) => {
                  if (toggleTextShortcut(event, slot)) return;
                  if (event.key === " " || event.key === "Enter") {
                    event.preventDefault();
                    selectSlot(slot.id);
                    if (event.key === "Enter" && slot.type === "text" && !disabled) setEditingPlaceholder(slot.id);
                  } else if ((event.key === "Delete" || event.key === "Backspace") && !disabled) {
                    event.preventDefault();
                    selectSlot(slot.id);
                    deleteSlotAt(slot.id);
                  }
                }}>
                {slot.type === "text" && editingPlaceholder === slot.id && (slot.style.direction === "vertical" ? (
                  <VerticalTextEditor slot={slot} value={slot.placeholder} label={`Edit the placeholder of ${name}`} format={format} scale={scale}
                    width={slot.rotation === 90 || slot.rotation === 270 ? slot.height * trimHeight : slot.width * trimWidth}
                    height={slot.rotation === 90 || slot.rotation === 270 ? slot.width * trimWidth : slot.height * trimHeight}
                    disabled={disabled} onFocus={endChangeGroup} onBlur={endChangeGroup}
                    onKeyDown={(event) => {
                      if (toggleTextShortcut(event, slot)) return;
                      if (historyShortcut(event)) return;
                      event.stopPropagation();
                      if (event.key === "Escape") setEditingPlaceholder(null);
                    }}
                    onChange={(placeholder) => changeLayout((current) => setSlotPlaceholder(current, LAYOUT_PAGE, slot.id, placeholder), `placeholder:${slot.id}`)} />
                ) : (
                  <textarea className="slot-text-editor" aria-label={`Edit the placeholder of ${name}`} autoFocus
                    value={slot.placeholder} disabled={disabled}
                    style={{
                      ...(slot.rotation ? {
                        inset: "auto", left: "50%", top: "50%",
                        width: slot.rotation === 90 || slot.rotation === 270 ? slot.height * trimHeight : slot.width * trimWidth,
                        height: slot.rotation === 90 || slot.rotation === 270 ? slot.width * trimWidth : slot.height * trimHeight,
                        transform: `translate(-50%, -50%) rotate(${slot.rotation}deg)`,
                      } : {}),
                      fontFamily: slot.style.fontFamily, fontSize: slot.style.fontSize / POINTS_PER_MM * scale,
                      color: slot.style.color, opacity: 0.6, fontWeight: slot.style.bold ? "bold" : "normal",
                      fontStyle: slot.style.italic ? "italic" : "normal", textAlign: slot.style.align,
                      textDecoration: slot.style.underline ? "underline" : "none", lineHeight: TEXT_LINE_HEIGHT,
                    }}
                    onMouseDown={(event) => event.stopPropagation()}
                    onClick={(event) => event.stopPropagation()}
                    onContextMenu={(event) => event.stopPropagation()}
                    onKeyDown={(event) => {
                      if (toggleTextShortcut(event, slot)) return;
                      // Undo and redo are handled for the whole window.
                      if (historyShortcut(event)) return;
                      event.stopPropagation();
                      if (event.key === "Escape") setEditingPlaceholder(null);
                    }}
                    onFocus={endChangeGroup}
                    onBlur={endChangeGroup}
                    onChange={(event) => {
                      const placeholder = event.target.value;
                      changeLayout((current) => setSlotPlaceholder(current, LAYOUT_PAGE, slot.id, placeholder), `placeholder:${slot.id}`);
                    }} />
                ))}
                {!disabled && (
                  <SlotResizeHandles slot={slot} name={name}
                    onMouseDown={(event, handle) => startSlotDrag(event, slot.id, "resize", handle)} />
                )}
              </div>
            );
          })}
          {slotDrag && dragPreview && dragPreview.guides.length > 0 && (
            <SnapGuides guides={dragPreview.guides} width={viewport.width} height={viewport.height}
              trimLeft={trimLeft} trimTop={trimTop} trimWidth={trimWidth} trimHeight={trimHeight} />
          )}
          {nudging.guides.length > 0 && (
            <SnapGuides guides={nudging.guides} width={viewport.width} height={viewport.height}
              trimLeft={trimLeft} trimTop={trimTop} trimWidth={trimWidth} trimHeight={trimHeight} />
          )}
          {active && toolsHost && selectedSlot && createPortal(<Fragment key={`${selectedId}:${selectedSlot.id}`}>
            {selectedSlot.type === "text" ? (
              <TextSlotTools style={selectedSlot.style} fonts={fonts} fontError={fontError} disabled={disabled}
                onShortcut={(event) => toggleTextShortcut(event, selectedSlot)}
                onStyle={changeTextStyle} onCommit={endChangeGroup}
                onRetryFonts={() => { setFontError(null); setFontRetry((value) => value + 1); }}>
                <SlotActions disabled={disabled} onRotate={rotateSelectedSlot} onDelete={() => deleteSlotAt()} />
              </TextSlotTools>
            ) : (
              <PhotoSlotTools fit={null} content={false} disabled={disabled} onFit={ignoreCommit} onZoom={ignoreCommit}
                onRotate={rotateSelectedSlot} onDelete={() => deleteSlotAt()} />
            )}
          </Fragment>, toolsHost)}
        </div>
        <div className="workspace-footer">
          <span>{layout && library ? `LAYOUT ${layoutIndex + 1} OF ${library.layouts.length}` : "NO LAYOUT SELECTED"}</span>
          <span className="guide-legend">
            <span>Bleed: {formatMargins(bleedMm)}</span><span>Trim edge</span><span>Safe Zone: {formatMargins(safeZoneMm)}</span>
            <span>Alt-drag to duplicate · Hold Ctrl for free placement</span>
          </span>
        </div>
      </section>
      {canvasMenu?.kind === "page" && <div role="menu" className="strip-menu" aria-label="Layout actions"
        style={{ left: Math.min(canvasMenu.x, window.innerWidth - 220), top: Math.min(canvasMenu.y, window.innerHeight - 100) }}>
        <button role="menuitem" type="button"
          onClick={() => { addSlot("photo", canvasMenu.centre); setCanvasMenu(null); }}>Add Photo Slot</button>
        <button role="menuitem" type="button"
          onClick={() => { addSlot("text", canvasMenu.centre); setCanvasMenu(null); }}>Add Text Slot</button>
      </div>}
      {canvasMenu?.kind === "slot" && (() => {
        const { slotId } = canvasMenu;
        const close = () => setCanvasMenu(null);
        return <div role="menu" className="strip-menu" aria-label="Slot actions"
          style={{ left: Math.min(canvasMenu.x, window.innerWidth - 220), top: Math.min(canvasMenu.y, window.innerHeight - 130) }}>
          <button role="menuitem" type="button"
            onClick={() => { changeLayout((current) => rotateSlot(current, LAYOUT_PAGE, slotId, -90)); close(); }}>Rotate left</button>
          <button role="menuitem" type="button"
            onClick={() => { changeLayout((current) => rotateSlot(current, LAYOUT_PAGE, slotId, 90)); close(); }}>Rotate right</button>
          <button role="menuitem" type="button" onClick={() => { deleteSlotAt(slotId); close(); }}>Delete</button>
        </div>;
      })()}
      {layoutDeleteTarget && <ModalDialog label="Delete Layout?" onClose={() => setLayoutDeleteTarget(null)}>
        <h2>Delete Layout?</h2>
        <p>Pages it was already applied to keep their Slots.</p>
        <div className="album-toolbar">
          <button type="button" onClick={confirmDeleteLayout}>Delete Layout</button>
          <button type="button" onClick={() => setLayoutDeleteTarget(null)}>Cancel</button>
        </div>
      </ModalDialog>}
      {gridDialogOpen && <GridLayoutDialog format={format} action="Create" disabled={disabled}
        onSubmit={(columns, rows) => {
          const created = createGridLayout(format, columns, rows);
          if (changeLibrary((current) => ({ ...current, layouts: [...current.layouts, created] }))) {
            selectLayout(created.id);
            setGridDialogOpen(false);
          }
        }} onClose={() => setGridDialogOpen(false)} />}
    </section>
  );
}

function ignoreOverflow() {}
function ignoreCommit() {}
