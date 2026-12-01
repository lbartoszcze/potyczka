# Changelog

## Unreleased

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
