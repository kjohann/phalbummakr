# 062 - Stable root-first Library loading and live scan feedback

Status: done · Type: feature · Depends on: 003, 037, 048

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

- [x] On opening an Album, enumerate and prepare all Photos directly in the
  Library root before processing Photos in its subfolders. Show the root grid
  as soon as its direct Photos are prepared, without waiting for the whole
  Library scan.
- [x] Use the existing capture-date ordering and path tie-breaker for the
  initial Folder. Do not expose a provisional first batch that will later
  reorder or insert Photos ahead of the user's position. Background discovery
  of descendant Photos does not change this Folder's grid order.
- [x] If the root contains no Photos, prepare and show the first non-empty
  Folder discovered instead, clearly identifying that Folder. Its direct
  Photos are also prepared and sorted before interaction. An entirely empty
  Library finishes in the normal empty state rather than staying loading.
- [x] Once the initial Folder is ready, allow browsing its Photos, Comparison,
  Reviewed actions and placing Photos in the Album while the rest of the
  Library scans. Album editing remains available during scanning.
- [x] Keep the Folder area visible in a loading state until the scan finishes,
  with Folder navigation disabled. Disable in-app Photo moves and copies and
  Folder creation and renaming while the opening scan is running, across all
  entry points. Explain the temporary restriction accessibly.
- [x] Preserve Reviewed marks, the meaning of "Mark all up to here as
  reviewed", next/previous navigation, Comparison, selection and remembered
  Folder positions. Restore saved progress for the initial Folder before
  interaction; later scan updates or completion do not reset progress or
  jump the grid back to an earlier saved position.
- [x] Throughout scanning, show an activity indicator, an updating counter
  with a clear meaning, and the current Folder or activity. Updates reach the
  UI before scan completion, including while preparing a large root Folder.
  Do not require a percentage or an "X of Y" total. Distinguish an initial
  wait from continued background scanning without implying the Library is
  complete.
- [x] Treat partial scan results as partial, never as proof that unseen
  Photos were removed. Preserve saved Reviewed marks and positions for paths
  not yet verified, including when saved progress loads after scan results.
  Apply confirmed-removal handling only when verification supports it,
  consistently with 048.
- [x] If scanning is incomplete or the USB drive disconnects, keep successfully
  loaded Photos visible, show a clear incomplete-scan warning or error, and
  provide Retry. Do not silently drop read failures or leave scanning active
  forever. Normal operation errors on unavailable Photos remain visible.
- [x] Opening another Album or closing the current one remains available
  during scanning. Cancel obsolete scan work where supported and always
  prevent its late results, warnings and completion events from affecting the
  current Album or Library. Do not add a separate Pause/Cancel control.
- [x] Measure time to the first usable Folder and total scan time before and
  after the change on the same representative Library and USB drive. Include
  reopening an unchanged Library, record cache conditions, and separate
  discovery, metadata work and subsequent Photo preparation where applicable.
  Record results in this issue; do not claim a throughput improvement from
  progressive display alone. Reduce avoidable file reads where the
  measurements support it.
- [x] Focused tests cover stable root-first results before descendant scan
  completion, empty-root fallback and an empty Library, progress events before
  completion, action gating, Reviewed actions and position restoration,
  incomplete scans and Retry, and stale results after switching or closing.
  Verify live feedback and continued interaction in the native app with a
  large USB Library.

## Investigation and design rationale

- Before changes, on the approved USB Library (2,447 Photos, 1,377 directly
  in the root, 26 Folders), the existing one-shot Rust scan took 66.451 s
  with OS cache state unknown and 12.140 s on an unchanged immediate reopen.
  A subsequent warm pass measured 0.004 s enumerating paths and 6.646 s
  reading Photo metadata. These are separate passes, not additive phase timings.
  The existing UI cannot show a usable Folder until the scan returns. On a
  subsequent warm native-app launch, the root grid appeared between 10.741 s
  and 17.410 s after launch (observation interval); initial thumbnails appeared
  later while the separate Usage checks were still running. Thumbnail
  preparation was not timed independently.
- After root-first traversal but before reducing duplicate opens, two scanner
  passes took 13.679 s to the root and 23.541 s in total (cache state unknown),
  then 2.687 s and 4.788 s on an immediate warm reopen.
- The scanner now opens each Photo once and reuses a buffered reader for image
  dimensions and EXIF. Two subsequent warm scanner passes took 2.608 s to the
  root and 4.604 s total, then 2.425 s and 4.393 s. These measurements include
  enumeration and metadata together, not thumbnail or Usage preparation.
  Cache conditions differed across the runs, so they do not prove a throughput
  improvement.
- On a warm native-app reopen, the root grid was visible by 3.745 s from
  launch while descendant scanning continued. Thumbnails were still loading at
  that observation and appeared later. Live root and descendant counters
  updated before completion, and selecting another Album Page worked during
  root preparation.
- Separate later warm passes measured discovery at 0.004 s and 0.009 s, and
  metadata preparation at 11.518 s and 11.114 s. These passes are not additive
  to the scan timings. Preparing the first four sorted root thumbnails
  sequentially in a separate empty temporary cache took 0.742 s, and rereading
  them from that cache took 0.026 s. This is not an end-to-end UI measurement;
  concurrent work and OS cache state can affect all timings.
- Opening the Album document already happens independently of Library
  scanning. The blocking Photo-list wait is the one-shot scan contract:
  [photos.rs](../src-tauri/src/photos.rs) walks the whole Library, reads Photo
  dimensions and EXIF metadata, then returns a sorted result;
  [PhotoBrowser.tsx](../src/ui/PhotoBrowser.tsx) installs that result after the
  request resolves.
- The existing content-index cache reuses byte hashes for Usage checks, not
  the metadata work in this scan. The USB fallback from
  [058](058-usage-on-drives-without-change-time.md) does not remove that work.
  The separate warm metadata pass above dominated path discovery.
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

## Verification

- The full frontend suite passed (592 tests). The Rust suite passed (65 tests;
  one existing environment-dependent benchmark ignored). Typecheck, lint and
  the production frontend build passed. `cargo fmt --check` also reports
  pre-existing formatting differences in unrelated Rust files.
- Native USB checks exercised live activity, the early grid and Album Page
  navigation. Focused scanner and PhotoBrowser tests cover ordering, fallback,
  Reviewed and Comparison actions, scroll restoration, Retry and cancellation.
- Review found that the Unused filter could temporarily empty at scan
  completion. Identity results from the same opening scan are now retained for
  unchanged Photos while newly discovered Photos are indexed; manual rescans
  still recheck identities.

## Earlier considerations and inbox

- The thumbnail-cache lifetime from [003](003-browse-photos.md) and rendition
  transport from [006 addendum](006-addendum.md) remain deferred: neither
  changes metadata scanning.
- The stale move warning from [032](032-smooth-moves-in-sort-mode.md) and the
  separate native Reviewed/move checks in [037](037-reviewed-photos.md) remain
  outside this opening-scan change.
- No inbox notes were resolved; the invalid PNG feedback concerns the files'
  format, not progressive scanning.

## Code review

Reviewed against `d69120c`. The Standards review reported no findings. The
Spec review identified the Unused-grid instability and missing separate
preparation timings; both were addressed and verified. No non-blocking review
findings remain.
