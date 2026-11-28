# 060 - Photo dragging stops working during Sorting

Status: doing · Type: bug · Depends on: 034, 039, 043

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
- [ ] Grid and Comparison drags continue to reach eligible Folder targets
  after repeated Sorting operations, without restarting.
- [x] The live count badge stays at its intended cursor-relative position.
- [ ] The faded Photo drag preview remains visible during the affected drags.
- [ ] Folder edge scrolling, Move/Copy feedback, selection batches and
  drop/cancel cleanup retain their existing behaviour.
- [ ] Focused regression checks and native verification cover the reproduced
  failure; typecheck and relevant lint checks pass.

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

## How to capture the next occurrence

1. Use the rebuilt executable at
   `src-tauri\target\release\phalbummakr.exe`, not the older Desktop copy.
   It has already been built for this handoff. To rebuild later, run
   `npm run tauri build`.
2. Sort normally. The temporary diagnostics record automatically in memory;
   nothing is uploaded or written to disk.
3. If dragging stops working, finish a failed drag over an eligible Folder,
   then click **Copy drag diagnostics** in the Photo pane before restarting.
   This replaces the clipboard contents. Check for the success message.
4. Paste the clipboard into a text file and save it, or paste it into the
   resumed agent session. The report is lost on restart unless copied out.
   Capture promptly: only the latest 240 entries are retained.
5. Include whether Folder highlighting/scrolling stopped, whether the faded
   Photo preview appeared, any error message, and the preceding action.
   A screenshot of the failed drag is useful but not required.

## Implementation and verification

- Temporary instrumentation lives in
  [usePhotoDragDiagnostics.ts](../src/ui/usePhotoDragDiagnostics.ts).
  Reports have schema 1 and marker `[DEBUG-drag-060]`.
- Capture-phase listeners observe even rejected drag events. Deferred
  observations record whether handlers cancelled the event and the resulting
  effects/types. State fields describe the state at capture; badge geometry
  is measured after dispatch and can lag the pointer's newest React update.
- Continuous drag/mouse events are sampled independently per event type
  (500 ms unless feedback changes); lifecycle events are retained unsampled.
  The ring contains at most 240 entries. Unknown payload type strings are
  replaced by `<other>`. No payload values, DOM text, image URLs, paths,
  Folder names or document titles are read into the report.
- `PhotoBrowser` records batch starts, cleanup reasons, Folder drop validity
  and operation start/result/error/finish counts. Folder eligibility reasons
  are exposed only as finite diagnostic attributes; the existing drop
  decisions, drag-image code and badge offsets are unchanged.
- `npm test -- src\ui\PhotoBrowser.test.tsx`: all 96 tests pass. Four new
  tests cover handled/rejected events and privacy, bounded storage/listener
  cleanup, alternating-event sampling, and explicit clipboard failure.
  Existing Move/Copy, Comparison, Folder scrolling and cleanup tests pass.
- Targeted ESLint, typecheck (also run by the build), and `git diff --check`
  pass. `npm run tauri build` produces the release executable successfully.
  Existing chunk-size and macOS bundle-identifier warnings are unchanged.
- The newly built executable has not been launched against the user's Library.
  Native clipboard export and capture of the intermittent failure await the
  user's next session. The original running executable was left open.

## Open acceptance criteria

- **Grid and Comparison drags keep working after repeated Sorting:** no fix
  has been verified in native use. Exercise the candidate over repeated Sorting,
  including a recurrence of the missing-types scenario.
- **Photo drag preview remains visible:** the user identified the missing faded
  preview as the visual difference, not badge displacement. The candidate does
  not change drag-image rendering; investigate and verify it during a recurrence.
- **Preserve Folder scrolling, feedback, batches and cleanup:** existing
  regressions pass for the diagnostic changes; native verification of the
  eventual fix remains required.
- **Regressions/native verification for the failure:** diagnostic regressions
  and release compilation pass, but they do not prove the reported bug fixed.
  Add a regression at the reproduced seam and verify the native fix.

## Earlier considerations and inbox

The earlier native drag/cleanup considerations in [034](034-drag-selected-photos.md),
[039](039-stop-photo-grid-drag-scrolling.md) and [043](043-default-photo-drag-action.md)
are relevant to the investigation but are not resolved by instrumentation.
Other earlier low-priority work is outside this diagnostic scope.
No inbox notes were resolved or removed.

## Code review

Direct review of the bounded diff checked privacy, event sampling, listener
cleanup, clipboard error reporting and unchanged drop eligibility. An initial
test listener spy leaked across tests; restoring it fixed those test-only
failures. Sampling was changed to track each continuous event type separately
so alternating `drag`/`dragover` events cannot flood the report.

## Future considerations (low priority)

No remaining non-blocking review findings. Remove all issue 060 instrumentation
(hook, diagnostic attributes/button/messages, call-site recording and diagnostic
tests) once the root cause is captured and the eventual fix is verified.
Its retention for this handoff is explicitly approved; it is not permanent
product functionality.
