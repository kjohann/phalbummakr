# 064 - Upright vertical text

Status: doing · Type: feature · Depends on: 009, 010, 011, 012, 014, 030, 050

## What

Add a Text direction option to existing Text Slots: Horizontal or Vertical.
Vertical means upright characters arranged in a single column from top to
bottom, not horizontal text rotated sideways.

This extends [009 - Text Slots](009-text-slots.md) and the narrow, tall Text
Slot workaround described in [014 - Slot rotation](014-slot-rotation.md).
Text direction and Slot rotation remain separate concepts.

The design was confirmed with the user.

## Acceptance criteria

- [x] Offer Horizontal / Vertical in the existing text-formatting tools,
  alongside alignment, without introducing a separate Slot type.
- [x] New Text Slots default to horizontal unless supplied by a Layout with
  vertical Text direction. Albums and Layouts saved without a Text direction
  continue to display horizontally.
- [x] Vertical text forms one top-to-bottom column. Letters, digits and
  punctuation each remain upright and stack individually: `2026!` occupies
  five character positions. Accents remain attached to their letters and
  combined emoji remain intact.
- [x] Each space and each explicit line break displays as one empty
  character position in the same column. Neither starts another column.
  Switching Text direction preserves the original text, including line
  breaks, without inserting or deleting characters.
- [x] Use a consistent vertical character step based on font size, with
  characters centred within the column. Do not add a character-spacing
  control.
- [x] Existing Left / Centre / Right alignment positions the column across
  the Slot's width. Vertical text always starts at the top; do not introduce
  additional vertical-alignment controls.
- [x] Keep existing font family, size, colour, bold and italic formatting
  available in vertical mode.
- [ ] In-place editing displays vertical text too, with working caret
  placement, selection, typing, deletion and paste. Editing and non-editing
  views agree on character positions and whitespace.
- [x] Switching direction swaps the writing extent (horizontal width and
  vertical height), while fitting the other dimension to the text's thickness.
  Keep the original text and Slot rotation unchanged.
- [x] Vertical Slots fit their width to the column and grow downward as text
  reaches the bottom. Deleting text shrinks the height again, but not below
  its initial or manually resized height. Preserve that minimum through
  saving/reopening, Layouts, copying and undo/redo.
- [x] Vertical resizing adjusts the writing height; the width remains fitted.
  Keep one column and the selected font size, and warn when growing text
  extends beyond the Page.
- [x] During overflow editing, keep the canvas clipped and pin the caret at
  the Slot's bottom edge instead of scrolling the text.
- [ ] Slot rotation still rotates the entire Slot and its content. Upright
  characters are defined relative to the unrotated Slot, not the Page.
- [x] Save and reopen Text direction with the Album. Preserve it when
  duplicating, copying and pasting Text Slots, and support undo/redo of
  direction changes without changing the text.
- [x] Layouts retain Text direction as text styling; applying a Layout adopts
  its direction. Placeholder text follows the Slot's direction and remains
  excluded from Page Export.
- [ ] Page Export matches the canvas's Text direction, character placement,
  whitespace, alignment, formatting and Slot rotation.
- [x] Resolve vertical underline using the user-approved allowance below:
  prefer a continuous line on the right when straightforward; otherwise
  omit it in vertical mode, preserve the setting for horizontal mode and
  document that limitation in this issue.
- [ ] Verify the new behavior with focused tests and native-app checks,
  including vertical editing and export. Preserve existing horizontal text
  behavior.

## Scope boundaries

- Single-column upright vertical text only: no automatic multi-column flow,
  grouped sideways digits, or language-specific vertical punctuation rules.
- No new character-spacing or vertical-alignment controls.
- Text direction does not replace or reinterpret Slot rotation.
- No ADR is needed: the agreed choices are reversible and do not establish
  a hard-to-reverse architectural trade-off.

## Verification plan

- Exercise letters, `2026!`, spaces, consecutive spaces, explicit line breaks,
  accented letters and combined emoji without splitting a visible character.
- Switch a multiline Text Slot between directions and verify that the
  original text survives unchanged.
- Check all three alignments, existing font styling, independent Slot
  rotation and overflow in a short or narrow Slot.
- Verify vertical in-place editing in the native app, including caret
  placement, selection, deletion, paste, spaces and line breaks.
- Check Album and Layout round trips, older files without a direction,
  duplicate/copy/paste, and undo/redo.
- Compare exported text against the canvas, including placeholder exclusion
  and whichever underline behavior is implemented.

## Future considerations (low priority)

- Vertical underline is non-blocking by explicit user agreement. The user
  does not consider it particularly useful in vertical mode and accepts
  omitting it if a continuous right-hand line is difficult or awkward.
  Preserve the underlying underline setting when returning to horizontal
  mode and record the implemented outcome here.
- Vertical underline is omitted; the saved setting is retained for horizontal
  text.

## Open acceptance criteria

- **In-place editing:** native caret placement, typing and deletion worked, and
  pointer selection is covered by a focused test. Native selection and paste
  still need a manual check: the UI automation backend could not deliver a drag
  or paste to the WebView2 editor.
- **Slot rotation:** the same Slot frame is used for vertical and horizontal
  content, but vertical editing and rendering in rotated Slots need a native
  check.
- **Page Export:** a native export of upright text, whitespace, accents and
  combined emoji matched the canvas. Export with rotation, alignments and font
  styling still needs comparison against the canvas.
- **Focused tests and native-app checks:** the full test suite, build and lint
  pass; the native selection, paste, rotation and styled-export checks above
  remain open.

## Earlier considerations reviewed

- 009, 009 addendum, 014 and 051: native typography, rotated editing and handle
  checks remain open for the interactions listed above; missing-font warnings
  and unrelated Photo interactions remain deferred.
- 010 and 012: broad workspace refactoring, colour management, export
  performance and other earlier follow-ups remain outside this issue.
- The inbox has no notes resolved by this change.

## Revised sizing verification

- Direction changes exchange the physical writing extent at 0, 90, 180 and
  270 degrees without changing text or rotation; the column width fits the font.
- Vertical text grows past the Page with a warning and shrinks after deletion
  to its persisted initial or manually resized height. Album reopening, Layout
  save/apply, Slot duplication/paste and direction undo/redo retain this behavior.
- Rotation and Page boundary adjustment preserve the physical minimum;
  proportional scaling scales it with the text.
- Layout placeholder editing also grows and shrinks to its saved minimum
  without storing placeholder text as Page content.
- This replaces the earlier initial five-character minimum and fixed,
  independently resizable vertical box.
- Validation: 617 tests pass; production build/typecheck and lint pass. The
  existing large-bundle warning remains. The native checks listed above are
  still open; revised sizing was verified through workspace regression tests.

## Code review

- Standards: no significant findings.
- Spec: fixed Layout application accidentally enlarging a vertical Slot with
  the same ID as an earlier horizontal Slot, and pinned the overflow caret as
  agreed. The subsequent native-check feedback replaces the initial height-only,
  fixed-box sizing. Native checks above remain open.
- Revised sizing: reviewed the uncommitted follow-up against the updated
  criteria and existing Slot geometry, resizing and persistence paths; no
  additional blocking findings.
