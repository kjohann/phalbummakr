# 062 - Stable root-first Library loading and live scan feedback

Status: todo · Type: feature · Depends on: 003, 037, 048

## What

Opening an Album with a large Library, particularly on a USB drive, can leave
the Photo pane showing only "Scanning library" for a long time. Make the first
useful Folder available before the whole Library has finished scanning, and
show live activity throughout the wait.

Prioritise a stable, complete root-Folder grid over showing an arbitrary first
100 Photos. Reading the rest of the Library must not later reshuffle that grid
or disrupt reviewing. If the root itself contains many Photos, preparing it can
still take time; communicate that work rather than promising immediate Photos.

Build on [048 - Protect progress during incomplete scans](048-incomplete-rescan-safety.md).
This issue concerns scans on Album opening, not
[049 - Automatic Rescan and manual feedback](049-automatic-rescan.md).
Preserve the Reviewed Photo and remembered-position behaviour from
[037](037-reviewed-photos.md).

## Acceptance criteria

- [ ] On opening an Album, enumerate and prepare all Photos directly in the
  Library root before processing Photos in its subfolders. Show the root grid
  as soon as its direct Photos are prepared, without waiting for the whole
  Library scan.
- [ ] Use the existing capture-date ordering and path tie-breaker for the
  initial Folder. Do not expose a provisional first batch that will later
  reorder or insert Photos ahead of the user's position. Background discovery
  of descendant Photos does not change this Folder's grid order.
- [ ] If the root contains no Photos, prepare and show the first non-empty
  Folder discovered instead, clearly identifying that Folder. Its direct
  Photos are also prepared and sorted before interaction. An entirely empty
  Library finishes in the normal empty state rather than staying loading.
- [ ] Once the initial Folder is ready, allow browsing its Photos, Comparison,
  Reviewed actions and placing Photos in the Album while the rest of the
  Library scans. Album editing remains available during scanning.
- [ ] Keep the Folder area visible in a loading state until the scan finishes,
  with Folder navigation disabled. Disable in-app Photo moves and copies and
  Folder creation and renaming while the opening scan is running, across all
  entry points. Explain the temporary restriction accessibly.
- [ ] Preserve Reviewed marks, the meaning of "Mark all up to here as
  reviewed", next/previous navigation, Comparison, selection and remembered
  Folder positions. Restore saved progress for the initial Folder before
  interaction; later scan updates or completion do not reset progress or
  jump the grid back to an earlier saved position.
- [ ] Throughout scanning, show an activity indicator, an updating counter
  with a clear meaning, and the current Folder or activity. Updates reach the
  UI before scan completion, including while preparing a large root Folder.
  Do not require a percentage or an "X of Y" total. Distinguish an initial
  wait from continued background scanning without implying the Library is
  complete.
- [ ] Treat partial scan results as partial, never as proof that unseen
  Photos were removed. Preserve saved Reviewed marks and positions for paths
  not yet verified, including when saved progress loads after scan results.
  Apply confirmed-removal handling only when verification supports it,
  consistently with 048.
- [ ] If scanning is incomplete or the USB drive disconnects, keep successfully
  loaded Photos visible, show a clear incomplete-scan warning or error, and
  provide Retry. Do not silently drop read failures or leave scanning active
  forever. Normal operation errors on unavailable Photos remain visible.
- [ ] Opening another Album or closing the current one remains available
  during scanning. Cancel obsolete scan work where supported and always
  prevent its late results, warnings and completion events from affecting the
  current Album or Library. Do not add a separate Pause/Cancel control.
- [ ] Measure time to the first usable Folder and total scan time before and
  after the change on the same representative Library and USB drive. Include
  reopening an unchanged Library, record cache conditions, and separate
  discovery, metadata work and subsequent Photo preparation where applicable.
  Record results in this issue; do not claim a throughput improvement from
  progressive display alone. Reduce avoidable file reads where the
  measurements support it.
- [ ] Focused tests cover stable root-first results before descendant scan
  completion, empty-root fallback and an empty Library, progress events before
  completion, action gating, Reviewed actions and position restoration,
  incomplete scans and Retry, and stale results after switching or closing.
  Verify live feedback and continued interaction in the native app with a
  large USB Library.

## Investigation and design rationale

- Opening the Album document already happens independently of Library
  scanning. The blocking Photo-list wait is the one-shot scan contract:
  [photos.rs](../src-tauri/src/photos.rs) walks the whole Library, reads Photo
  dimensions and EXIF metadata, then returns a sorted result;
  [PhotoBrowser.tsx](../src/ui/PhotoBrowser.tsx) installs that result after the
  request resolves.
- The existing content-index cache reuses byte hashes for Usage checks, not
  the metadata work in this scan. The USB fallback from
  [058](058-usage-on-drives-without-change-time.md) does not remove that work.
  The dominant cost on the target USB Library has not yet been measured.
- Reviewed marks and Comparison entries are path-based, but next/previous
  depends on grid order and saved scroll positions are pixel offsets.
  Reordering would preserve marks while still disrupting the user's place.
  "Mark all up to here as reviewed" also needs a stable Folder order.
- The grid contains only the current Folder's direct Photos. Preparing that
  complete set first permits a stable grid while descendants are scanned.
  Correct capture-date ordering of the first 100 cannot be guaranteed without
  examining the remaining Photos in that same Folder.

## Scope boundaries

- No persistent Photo-metadata cache in this first implementation. Reconsider
  one only if measurements justify the additional invalidation and
  USB-filesystem trade-offs.
- Do not add automatic foreground rescanning, a filesystem watcher or
  persisted last-visited-Folder restoration. Startup continues to target the
  root, with the agreed empty-root fallback.
- Do not change manual Rescan behaviour merely to match the opening-scan
  restrictions. Keep shared scan mechanisms compatible with 048 and 049.
- Do not assume greater read concurrency speeds up USB storage. Choose
  optimisations from measurements, and keep the initial usable Folder
  responsive while background work continues.
- Existing domain terms remain unchanged; no new glossary entry or ADR is
  needed for this design.
