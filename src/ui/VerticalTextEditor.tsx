import { useEffect, useRef, useState, type FocusEventHandler, type KeyboardEventHandler, type Ref } from "react";
import { POINTS_PER_MM, TEXT_LINE_HEIGHT, type PageFormat, type TextSlot } from "../core";
import { measureTextSlot, textGraphemes } from "./textLayout";

interface Props {
  slot: TextSlot;
  value: string;
  label: string;
  format: PageFormat;
  scale: number;
  width: number;
  height: number;
  disabled: boolean;
  editorRef?: Ref<HTMLTextAreaElement>;
  onChange: (value: string) => void;
  onFocus: FocusEventHandler<HTMLTextAreaElement>;
  onBlur: FocusEventHandler<HTMLTextAreaElement>;
  onKeyDown: KeyboardEventHandler<HTMLTextAreaElement>;
}

export default function VerticalTextEditor({ slot, value, label, format, scale, width, height, disabled,
  editorRef, onChange, onFocus, onBlur, onKeyDown }: Props) {
  const textarea = useRef<HTMLTextAreaElement | null>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  const [selection, setSelection] = useState({ start: 0, end: 0, focused: false });
  useEffect(() => () => stopDrag.current?.(), []);
  const graphemes = textGraphemes(value);
  const offsets = [0];
  for (const grapheme of graphemes) offsets.push(offsets[offsets.length - 1] + grapheme.length);
  const layout = measureTextSlot({ ...slot, text: value }, format, !value);
  const factor = scale / POINTS_PER_MM;
  const step = slot.style.fontSize * TEXT_LINE_HEIGHT * factor;
  const columnWidth = layout.columnWidth * factor;
  const columnX = slot.style.align === "left" ? 0 : slot.style.align === "center"
    ? (width - columnWidth) / 2 : width - columnWidth;

  function updateSelection(input = textarea.current, focused = input === document.activeElement) {
    if (input) setSelection({ start: input.selectionStart, end: input.selectionEnd, focused });
  }

  function select(anchor: number, focus: number) {
    textarea.current?.setSelectionRange(Math.min(anchor, focus), Math.max(anchor, focus), focus < anchor ? "backward" : "forward");
    updateSelection();
  }

  function indexAt(offset: number) {
    const index = offsets.findIndex((position) => position >= offset);
    return index < 0 ? offsets.length - 1 : index;
  }

  function onPointerDown(event: React.MouseEvent<HTMLDivElement>) {
    event.stopPropagation();
    if (disabled || event.button !== 0) return;
    event.preventDefault();
    const surface = event.currentTarget;
    const bounds = surface.getBoundingClientRect();
    const offsetAt = (x: number, y: number) => {
      const localY = slot.rotation === 90 ? bounds.right - x : slot.rotation === 180 ? bounds.bottom - y
        : slot.rotation === 270 ? x - bounds.left : y - bounds.top;
      return offsets[Math.max(0, Math.min(offsets.length - 1, Math.round(localY / step)))];
    };
    const input = textarea.current;
    if (!input) return;
    input.focus({ preventScroll: true });
    const anchor = event.shiftKey ? input.selectionStart : offsetAt(event.clientX, event.clientY);
    select(anchor, offsetAt(event.clientX, event.clientY));
    stopDrag.current?.();
    const move = (next: MouseEvent) => select(anchor, offsetAt(next.clientX, next.clientY));
    const stop = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", stop);
      stopDrag.current = null;
    };
    stopDrag.current = stop;
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", stop);
  }

  const selectedFrom = indexAt(selection.start);
  const selectedTo = indexAt(selection.end);
  return <div className="vertical-text-editor" onMouseDown={onPointerDown} onClick={(event) => event.stopPropagation()}
    onContextMenu={(event) => event.stopPropagation()}
    style={{ left: "50%", top: "50%", width, height, transform: `translate(-50%, -50%) rotate(${slot.rotation ?? 0}deg)` }}>
    {selection.focused && selectedFrom !== selectedTo && <div className="vertical-text-selection"
      style={{ left: columnX, top: selectedFrom * step, width: columnWidth, height: (selectedTo - selectedFrom) * step }} />}
    {selection.focused && selectedFrom === selectedTo && <div className="vertical-text-caret"
      style={{ left: columnX, top: Math.min(selectedFrom * step, Math.max(0, height - 1)), width: columnWidth }} />}
    <textarea className="slot-text-editor vertical-text-input" aria-label={label} autoFocus disabled={disabled} value={value}
      ref={(node) => {
        textarea.current = node;
        if (typeof editorRef === "function") editorRef(node);
        else if (editorRef) editorRef.current = node;
      }}
      onFocus={(event) => { updateSelection(event.currentTarget, true); onFocus(event); }}
      onBlur={(event) => { updateSelection(event.currentTarget, false); onBlur(event); }}
      onSelect={() => updateSelection()}
      onChange={(event) => { onChange(event.target.value); updateSelection(event.currentTarget); }}
      onKeyDown={(event) => {
        if (!event.altKey && !event.ctrlKey && !event.metaKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
          event.preventDefault();
          const input = event.currentTarget;
          const backward = input.selectionDirection === "backward";
          const focus = backward ? input.selectionStart : input.selectionEnd;
          const anchor = backward ? input.selectionEnd : input.selectionStart;
          const next = offsets[Math.max(0, Math.min(offsets.length - 1, indexAt(focus) + (event.key === "ArrowUp" ? -1 : 1)))];
          select(event.shiftKey ? anchor : next, next);
        }
        onKeyDown(event);
      }} />
  </div>;
}
