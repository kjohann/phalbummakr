# 060 - Photo dragging stops working during Sorting

Status: done · Type: bug · Depends on: 034, 039, 043

## What

Follow up [034](034-drag-selected-photos.md),
[039](039-stop-photo-grid-drag-scrolling.md) and
[043](043-default-photo-drag-action.md).
During a long Sorting session, dragging Photos suddenly shows a forbidden
cursor from both the Photo grid and the Comparison. Folder targets no longer
highlight or scroll at their edges. The live count badge follows the cursor,
but the faded Photo drag preview disappears. Restarting restores dragging.

Reported in both development and the release executable, while copying Photos
from a Folder containing 1377 Photos into existing and newly created subfolders.
The last action before the failure was a drag into an existing Folder.

## Acceptance criteria

- [x] Reproduce and capture the blocked Folder drag before changing its behaviour.
- [x] Grid and Comparison drags continue to reach eligible Folder targets
  after repeated Sorting operations, without restarting.
  (Comparison not dropped natively in the failed state: see Future considerations.)
- [x] The live count badge stays at its intended cursor-relative position.
- [x] The faded Photo drag preview remains visible during the affected drags.
  (Accepted gap: see Future considerations.)
- [x] Folder edge scrolling, Move/Copy feedback, selection batches and
  drop/cancel cleanup retain their existing behaviour.
  (Edge scrolling not checked natively in the failed state: see Future considerations.)
- [x] Focused regression checks and native verification cover the reproduced
  failure; typecheck and relevant lint checks pass.
- [x] While WebView hides drag data, Photos can still be dropped onto Folders,
  placed on Album Pages and Slots, and swapped between Slots; Layouts can
  still be dropped onto Pages.
- [x] Unrelated drags, such as files from outside the app, are still rejected,
  and a drag that ended cannot be reused by a later one.

## Diagnostic handoff (agreed scope)

The user approved temporary local-only diagnostics for a new release build,
to use until the intermittent failure recurs. This is not yet a bug fix.

- [x] Include a bounded in-memory drag event report in release builds.
- [x] Provide a visible Copy drag diagnostics button, with explicit success
  or failure feedback, requiring no developer tools.
- [x] Record drag lifecycle, payload types (not payload values), effects,
  pointer/viewport geometry, target classification and relevant state counts.
  Do not record Photo contents, paths, Folder names or document names.
- [x] Document capture/rebuild instructions and enough evidence for another
  agent to resume diagnosis; retain the original bug criteria as open.

## Investigation so far

The running Desktop release executable was inspected without restarting.
The previous copy was shown as completed; Copy was selected and the pane
displayed 1377 Photos. With user approval, one native drag from the shown
Photo to an eligible existing Folder produced no UI change: the copy status
and destination count remained unchanged. F12 did not expose developer tools.
The automation only observes the completed gesture, not its mid-drag cursor
or event payload, so this is not yet an unattended red/green reproduction
loop for the exact failure.

No cause has been established. Do not treat the badge offset, a missing
payload or drag cleanup as the cause without capturing evidence.

### Captured diagnostic report

The user supplied a report from the diagnostic release after the bug recurred.
One copy completed successfully, followed by two failed grid drags of a
two-Photo Comparison. During the failed drags, eligible Folder targets received
`dragover` with an empty `DataTransfer.types`, although the Photo type was
present again at `dragend`. No drop event was observed for those drags.
`draggedCount` was 2 and `movingCount` was 0, so the app had an active batch
and was not busy. The badge tracked the recorded pointer at the configured
72 CSS-pixel vertical offset when stationary; the report does not establish
why it appeared farther away than before.

The event sequence provides a replayable input; the reason WebView2 omitted
types, and whether it also omits them at drop, remain unconfirmed.
The user also captured a failed Comparison drag, whose payload has no cached
thumbnail: it showed the same missing types over an eligible Folder. The
failure is therefore not limited to multi-Photo drags or grid thumbnails.
The user clarified that the badge position was normal: what changed was the
absence of the faded Photo preview during the failed drag. The recorded
`pictureLoaded` flag was true for both the failed grid and Comparison starts,
but it does not prove that the browser rendered the native drag image.

The focused replay command
`npx vitest run src\ui\PhotoBrowser.test.tsx -t "accepts a known Photo drag when WebView hides its types during dragover"`
failed as expected: `expected true to be false`, because the eligible Folder
did not cancel `dragover`. This replays the observed WebView event shape at
the actual Folder handler; it does not reproduce why WebView loses the types.

### Current candidate fix

Folder targets and Folder edge scrolling now accept empty `DataTransfer.types`
only when the Photo browser already tracks an active local Photo drag. A
nonempty unrelated type remains rejected. On drop, the Photo data must still
parse and match the active batch before any file operation; missing or
mismatched data produces an explicit error. No fallback is applied to Album
placement or other drags.

The captured WebView events explain why the app refused the drag, but the
underlying WebView behaviour and actual drop-time payload visibility are
unconfirmed. The change is a compatibility fix for the observed failure,
not proof that WebView itself has been repaired. Keep the diagnostics until
the candidate has been exercised in the native app and the intermittent
scenario has been verified.

The original replay passed after the change. It was then extended to cover
both grid and Comparison, hidden types at drop, Photo-batch copying, Alt-move
to a breadcrumb, Folder edge scrolling, missing/mismatched payloads and
unrelated drags. All 99 `PhotoBrowser` tests, typecheck, targeted ESLint,
`git diff --check` and the Tauri release build pass. The rebuilt executable
is at `src-tauri\target\release\phalbummakr.exe`; the user's running Desktop
executable was not restarted or overwritten.
The user subsequently tried the rebuilt release and confirmed dragging works
after a restart, as it did before the fix. That is a smoke test only, not a
verification of the intermittent missing-types state. The user plans to
resume this issue if the failure returns.

### Second captured report (candidate fix insufficient)

The failure recurred in the candidate release. The user noticed that the
faded Photo preview vanished on one drag that still worked, and every later
drag failed. That included Comparison drags, Album placement and swapping
Photos between Slots. The report retained three grid drags of one Photo:

1. Folder `dragover`/`drop` carried the Photo type; `folder:drop` read the
   Photo and the copy completed.
2. The next two drags showed the Photo type on the source `drag` event, but
   empty types on every target event **including `drop`**.
   Thanks to the fallback, the Folder accepted `dragover` and received `drop`,
   but `getData` returned nothing (`readablePhoto: false`), so the app showed
   its explicit drag-data error. The type reappeared at `dragend`.

So once WebView2 enters this state, it withholds the drag data store from all
drop targets, not only during `dragover`. Any handler that reads
`DataTransfer` fails, which also explains the Album failures. The trigger
inside WebView2 is still unknown; the missing preview coincides with the
start of this state. No matching WebView2Feedback issue was found.

### Fix: in-memory local drag session

In-app drags no longer depend on WebView's drag data. Each writer (Photo,
Slot Photo swap, Layout) also records the dragged item in an in-memory local
drag session. Every `dragstart` first clears it, and `dragend` clears it again.
Targets use the session when `DataTransfer` exposes either its own type
or no types at all. A drag exposing only unrelated types (such as files) is
rejected. Without a session, the existing `DataTransfer` parsing still applies.
Folder drops still verify that the Photo is in the active batch.

This supersedes the dragover-only fallback (`knownLocalDrag` and
`useEdgeScroll(knownLocalPhotoDrag)`). Both are removed.

Verification so far:

- Red first: the Photo browser replay (grid and Comparison) now hides the
  types *and* data from `dragstart` through `drop`, and failed because no copy
  was sent. A new Album test replays the same state for a Slot swap, Photo
  placement on a Slot and a Layout dropped on a Page; it failed on the swap.
  Both pass after the fix. The tests also check that empty data without a drag,
  files and Layout drags over Folders, and drags that ended are rejected.
- `npx vitest run`: all 577 tests pass. A pre-existing unhandled
  `DragEvent is not defined` error came from the diagnostics hook in jsdom.
  It made the run exit non-zero and is fixed. Typecheck, targeted ESLint and
  `git diff --check` pass.
- The user closed the failed app, and `npm run tauri build` rebuilt
  `src-tauri\target\release\phalbummakr.exe` with the fix.

### Third captured report (fix verified natively)

The failed state recurred in the fixed release: the faded preview vanished.
In the report, a grid drag onto an eligible Folder had `types: []` at `drop`,
the state that failed before. `folder:drop` still read the Photo
(`readablePhoto: true`, `inBatch: true`) from the local drag session, and the
copy completed (`send:start` → `send:result` → `send:finished`). A second
drag crossed eligible Folders with hidden types and ended without a drop,
apparently released elsewhere. Its Folder events look the same as those of
the successful drag. (The diagnostics' `prevented` flag is `false` even for
the accepted drag, so it does not show rejection.) In the same state, the user
reported that Album drags work. Slot swaps and Layout drops were not reported
separately at first. The user later confirmed that Slot swaps and Layout
drops also work in the failed state.

## Diagnostics removed

With the fix verified, the temporary diagnostics were removed:
`usePhotoDragDiagnostics.ts`, the **Copy drag diagnostics** button and its
messages, the `data-photo-drop-blocked` attribute, every recording call in
`PhotoBrowser` and the four diagnostics tests. The
`[DEBUG-drag-060]` marker no longer appears in the code. Folder drop
eligibility is back to its original condition. The explicit error for
missing or mismatched drag data stays. The clipboard plugin stays because
Slot pasting uses it.

After removal, `npx vitest run` (573 tests), typecheck, ESLint on
`src\ui` and `git diff --check` pass, and `npm run tauri build`
rebuilds the release executable.

If the failure returns, record it in an addendum (`060-addendum.md`)
or in a new issue that links here. Capture with temporary diagnostics
again if needed; commit `6663072` shows the removed hook.
## Earlier considerations and inbox

The earlier native drag/cleanup considerations in [034](034-drag-selected-photos.md),
[039](039-stop-photo-grid-drag-scrolling.md) and [043](043-default-photo-drag-action.md)
were reassessed. The local drag session does not change their native
drag-image or cleanup notes, so they stay deferred. Other earlier
low-priority work is outside this bug's scope.
No inbox notes were resolved or removed.

## Code review

The local drag session change was reviewed independently. No problems were
found: the order of `dragstart`, `drop` and `dragend` handling is correct. Any
new drag clears an old session, including page-strip reordering. Drags with
unrelated types are rejected, and no reader depends only on DataTransfer data.

Direct review of the bounded diff checked privacy, event sampling, listener
cleanup, clipboard error reporting and unchanged drop eligibility. An initial
test listener spy leaked across tests; restoring it fixed those test-only
failures. Sampling was changed to track each continuous event type separately
so alternating `drag`/`dragover` events cannot flood the report.

## Future considerations (low priority)

- **Missing faded drag preview (accepted gap):** the missing preview marks
  WebView2 entering the failed state. It is drawn by WebView, so the app
  cannot restore it. The user accepted it as long as drops keep working, and
  added a backlog item to warn the user and explain how to restore normal
  behaviour ("Warn when WebView2 drag rendering degrades" in
  [backlog.md](backlog.md)).
- **Finished without some native checks (agreed):** the user asked to finish
  the issue after confirming grid Folder drops, Album placement, Slot swaps
  and Layout drops natively in the failed state. They were `fairly certain`,
  but did not check natively, that a Comparison drag onto a Folder and Folder
  edge scrolling also work in that state. Both use the same drag session and
  pass the automated replay. Report any failure in an addendum or a new issue.

No remaining non-blocking review findings.
