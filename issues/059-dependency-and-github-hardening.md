# 059 - Local dependency safety

Status: todo · Type: feature · Depends on: none

## What

Reduce the risk of malicious or compromised dependency releases running on the
owner's development machine. This is a private, single-user hobby app, not a
service for outside users; broad GitHub repository hardening and comprehensive
vulnerability monitoring are not part of this issue.

Keep dependency updates deliberate and make ordinary installs use the reviewed
lockfiles. Add a 14-day minimum release age for JavaScript registry packages,
deny dependency lifecycle scripts by default, and enable Dependabot alerts.
Prefer the smallest package-manager change that can enforce these requirements;
avoid unrelated dependency upgrades or app behaviour changes.

## Acceptance criteria

- [ ] Agent guidance requires asking the user before adding or upgrading
  dependencies, running dependency-update commands, or deleting/regenerating a
  lockfile.
- [ ] JavaScript installs enforce a strict 14-day minimum release age for
  locked registry dependencies, including transitive and development
  dependencies; missing publication-age evidence is rejected.
- [ ] Dependency lifecycle scripts are denied by default, with only the
  individually reviewed scripts required by the existing build permitted.
- [ ] Routine JavaScript installs use the committed lockfile without
  re-resolving dependencies; Cargo tests/builds use the committed lockfile with
  `--locked`.
- [ ] Dependabot alerts are enabled for the repository.
- [ ] Existing app behaviour and unrelated dependency versions are unchanged;
  any unavoidable lockfile or package-manager migration differences are
  reviewed and documented.
- [ ] Focused verification demonstrates the release-age policy on locked
  transitive packages, including rejection below 14 days and acceptance at or
  above 14 days, and confirms that missing age evidence is rejected.
