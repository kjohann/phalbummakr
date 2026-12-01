# 063 - Resize the Folder area vertically

Status: done · Type: tweak · Depends on: 020, 033

## What

Let the divider between Folders and Photos in the left pane be dragged up or
down, trading space between the two areas in every mode that shows Photos.
Keep the current initial size; this small change does not add a saved preference.

## Acceptance criteria

- [x] Dragging the divider vertically makes the Folder area taller or shorter
  and gives the remaining space to Photos; both areas scroll independently.
- [x] Resize limits keep both areas usable, including after the window shrinks.
- [x] The divider supports Up/Down arrow keys and is hidden when there are no
  subfolders. Folder navigation, Compact and Photo interactions keep working.

## Verification plan

Test through PhotoBrowser's visible separator (agreed with the user), then check
real layout, dragging and scrolling in a browser. Run typechecking, lint and the
full frontend test suite.

## Verification

- Added two PhotoBrowser UI tests for dragging, arrow keys, limits, window
  shrinking, hiding without subfolders and cleanup during an active resize.
- All 575 frontend tests pass; lint and the production build pass. The existing
  bundle-size warning remains unrelated.
- Browser check with mock Photo ports: dragging grew Folders from 192 to 292 px
  while Photos shrank from 422 to 322 px. Both areas scrolled independently.
  At the maximum, Photos retained 100 px; shrinking the host from 700 to 400 px
  clamped Folders to 214 px and retained 100 px for Photos.
- Compact, navigation and existing Photo interactions are covered by the
  PhotoBrowser regression suite. The divider uses the existing mouse-drag and
  arrow-key pattern from the Side pane's width control.

## Earlier considerations reviewed

- 020's native menu checks, shared settings defaults and Compact prop cleanup
  remain unrelated; this issue adds no settings or menu commands.
- 033's shared Folder/Grid props and native edge-scroll check, and 039/060's
  native Photo-drag follow-ups, remain deferred: the Photo drag handlers and
  edge-scroll implementation are unchanged.
- 028's grid arrow-key scrolling remains deferred; separator key events are
  kept out of Photo navigation by the existing separator guard.
- No inbox notes were resolved by this change.

## Code review

- Standards: no significant issues found.
- Spec: no significant issues found.

## Future considerations (low priority)

- None raised by the final review.
