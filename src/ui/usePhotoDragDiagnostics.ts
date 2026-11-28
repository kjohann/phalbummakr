import { useEffect, useRef } from "react";

interface DragState {
  draggedCount: number;
  movingCount: number;
  shownCount: number;
  selectedCount: number;
  copyByDefault: boolean;
  altDrag: boolean;
  overFolder: boolean;
  canCopy: boolean;
  canMove: boolean;
  sortActive: boolean;
  workAreaZoom: number;
}

type Detail = Record<string, string | number | boolean | null>;
const LIMIT = 240;
const KNOWN_TYPES = new Set([
  "application/x-phalbummakr-photo", "application/x-phalbummakr-layout",
  "Files", "text/plain", "text/html", "text/uri-list",
]);

// Temporary issue 060 instrumentation; never include DOM text, URLs or payload values.
export function usePhotoDragDiagnostics(state: DragState) {
  const current = useRef(state);
  current.current = state;
  const entries = useRef<object[]>([]);
  const total = useRef(0);
  const started = useRef(Date.now());
  const api = useRef({
    record(event: string, detail: Detail = {}) {
      total.current += 1;
      entries.current.push({ ms: Date.now() - started.current, event, ...current.current, ...detail });
      if (entries.current.length > LIMIT) entries.current.shift();
    },
    report() {
      const viewport = window.visualViewport;
      return JSON.stringify({
        diagnostic: "[DEBUG-drag-060]",
        schema: 1,
        userAgent: navigator.userAgent,
        devicePixelRatio: window.devicePixelRatio,
        viewport: {
          width: window.innerWidth, height: window.innerHeight,
          scale: viewport?.scale, offsetLeft: viewport?.offsetLeft, offsetTop: viewport?.offsetTop,
          visualWidth: viewport?.width, visualHeight: viewport?.height,
        },
        totalEntries: total.current,
        retainedEntries: entries.current,
      }, null, 2);
    },
  });

  useEffect(() => {
    let nativeDrag = false;
    const samples = new Map<string, { signature: string; time: number }>();
    let mounted = true;
    const observe = (event: Event) => {
      if (event.type === "mousemove" && !nativeDrag && current.current.draggedCount === 0) return;
      if (event instanceof KeyboardEvent && !["Alt", "Escape"].includes(event.key)) return;
      if (event.type === "dragstart") nativeDrag = true;
      const element = event.target instanceof Element ? event.target : null;
      const region = element?.closest(".folder-tile, .photo-breadcrumbs, .folder-area, .photo-grid, .sort-view");
      const area = region?.classList.contains("folder-tile") ? "folder"
        : region?.classList.contains("photo-breadcrumbs") ? "breadcrumb"
        : region?.classList.contains("folder-area") ? "folder-area"
        : region?.classList.contains("photo-grid") ? "grid"
        : region?.classList.contains("sort-view") ? "comparison" : "other";
      const transfer = "dataTransfer" in event ? (event as DragEvent).dataTransfer : null;
      const detail: Detail = {
        area,
        targetTag: element?.tagName ?? null,
        draggableTag: element?.closest("[draggable=true]")?.tagName ?? null,
        eligibleTarget: Boolean(element?.closest(".drop-target")),
        blockedReason: element?.closest("[data-photo-drop-blocked]")?.getAttribute("data-photo-drop-blocked") ?? null,
        types: JSON.stringify(Array.from(transfer?.types ?? [], (type) => KNOWN_TYPES.has(type) ? type : "<other>")),
        effectAllowed: transfer?.effectAllowed ?? null,
        altKey: event instanceof MouseEvent || event instanceof KeyboardEvent ? event.altKey : false,
      };
      if (event instanceof MouseEvent) {
        detail.x = event.clientX;
        detail.y = event.clientY;
        detail.screenX = event.screenX;
        detail.screenY = event.screenY;
        detail.buttons = event.buttons;
      }
      if (event instanceof KeyboardEvent) detail.key = event.key;
      // Sample continuous events, but retain every lifecycle event and feedback change.
      const signature = JSON.stringify([event.type, area, detail.types, detail.eligibleTarget,
        detail.blockedReason, transfer?.dropEffect, current.current]);
      if (["drag", "dragover", "mousemove"].includes(event.type)) {
        const previous = samples.get(event.type);
        if (signature === previous?.signature && Date.now() - previous.time < 500) return;
        samples.set(event.type, { signature, time: Date.now() });
      }
      if (["drop", "dragend", "mousemove"].includes(event.type)) nativeDrag = false;
      const stateBefore = { ...current.current };
      // Capture even unhandled events; inspect cancellation after React's handlers have run.
      queueMicrotask(() => {
        if (!mounted) return;
        const badge = document.querySelector(".photo-drag-count")?.getBoundingClientRect();
        api.current.record(`native:${event.type}`, {
          ...stateBefore, ...detail,
          prevented: event.defaultPrevented,
          dropEffect: transfer?.dropEffect ?? null,
          effectAllowedAfter: transfer?.effectAllowed ?? null,
          typesAfter: JSON.stringify(Array.from(transfer?.types ?? [], (type) => KNOWN_TYPES.has(type) ? type : "<other>")),
          badgeLeft: badge?.left ?? null, badgeTop: badge?.top ?? null,
          badgeWidth: badge?.width ?? null, badgeHeight: badge?.height ?? null,
        });
      });
    };
    const events = ["dragstart", "drag", "dragenter", "dragover", "dragleave", "drop", "dragend",
      "mousemove", "blur", "focus", "keydown", "keyup"];
    for (const event of events) window.addEventListener(event, observe, true);
    return () => {
      mounted = false;
      for (const event of events) window.removeEventListener(event, observe, true);
    };
  }, []);

  return api.current;
}
