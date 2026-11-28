# 061 – Start with Copy as the default Photo drag action

Status: done · Type: tweak · Depends on: 043

## What

Change [043 - Default Photo drag action](043-default-photo-drag-action.md): when
the app starts, the Photo pane's Move / Copy toggle selects Copy instead of
Move, so Sorting copies Photos to Folders by default. The toggle is one
session-wide choice shared by Album and Sort modes, so it starts as Copy in
both.

## Acceptance criteria

- [x] A new app session starts with Copy as the default Photo-to-Folder drag
  action; Alt-drag then moves.
- [x] The choice still survives mode, Album and Library changes within the
  session and is still not persisted across app restarts.
- [x] Typecheck, lint and the frontend suite pass.

## Implementation and verification

`App` now initialises its session-only `copyByDefault` state to `true`; the
README Sorting section says the app starts with Copy. The App regression from
043 was flipped first (red), then passed: it starts pressed on Copy, keeps a
switch to Move across Sort mode and an Album/Library change, writes nothing,
and starts on Copy again in a new app session. Existing PhotoBrowser tests
already cover Alt inverting a Copy default at drop. Typecheck, lint and all 577
frontend tests pass.

## Code review

### Standards

Direct review of this one-line change and test update against `7b5f7a6`: no
findings. No baseline smells apply.

### Spec

Direct review against this issue: all criteria met, no scope creep.
`PhotoBrowser`'s own `copyByDefault = false` prop fallback is unchanged because
App always passes the value.

## Future considerations (low priority)

No remaining non-blocking review findings.

## Earlier considerations and inbox

The earlier deferred considerations (see [043](043-default-photo-drag-action.md))
are unrelated to this default and remain deferred. No inbox notes are resolved.
