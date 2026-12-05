# Changelog

## Unreleased

- The release tools' waits (the three tarball, `tar` and `git` in the build, the gate's round)
  are said on standard error (`czekam` / `koniec czekania` / `blad czekania`) and kept in Stado's
  register of open waits (`stado waits`); the download is no longer cut short after a time.

- The release gate's player is the program Stado's evaluation family names, read with
  `familyProgram` of `@wisent-ai/stado-program` (`^0.2.0`); no program named refuses the release
  with the command, what Stado said and what settles it.

- The browser game is released through Stado's change queue and served by Stado's site hosting
  instead of the GitHub Pages workflow, which is removed: a release is made only after its gate
  served the build and played one round in a browser through Probierz
  (`tools/release/one-round.mjs`).
- THREE.js 0.160.0 ships inside the release, checked against the npm registry's published
  integrity, and the import map points at it; the game loads nothing from unpkg.
- Glina's art modules and card art ship inside the release at the commit
  `tools/release/pins.json` pins; the drifted copy under `web/art/` is removed.
- **Export save** and **Import save** move a player's progress between browsers as a file; an
  import is checked whole and refused with why before anything changes.
