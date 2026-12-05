# A browser auto-battle game released only after a round was played

## Behaviour
A player opens Potyczka in a browser, picks a race and watches the army fight a wave on its own, drafting a card per win. Progress stays in the browser and moves to another one as a save file the player exports and imports. Every release carries the game, THREE.js and Glina's art at pinned versions, and is served by Stado's site hosting only after its gate played one round in a browser. Written from `tools/release/build.mjs`, `tools/release/one-round.mjs`, `web/lib/run/progress.js` and `web/game.js` on 2026-11-29.

## Participants
- the player: plays in a browser, exports and imports the save.
- Stado: queues the change, runs the release, hosts the site, names the evaluation program.
- Probierz: plays the round of the gate as the evaluation alternative.
- the npm registry and Glina's repository: the pinned sources of THREE.js and the art.

## Transitions
### release
From `submitted` to `staged` when a change to the game passes Stado's queue.
- outcome `staged`: the build carries the pinned three (integrity checked) and Glina (pinned commit), and one round was played in a browser with no error; cause `success`; test `tests/tools/release-refusals.mjs::the_gate_plays_one_round_through_the_evaluation_alternative_and_releases_only_after_it`
- outcome `refused-integrity`: three's tarball does not match the pinned integrity; the build stops naming both digests; cause `integrity`; test `tests/tools/release-refusals.mjs::a_three_tarball_that_is_not_the_pinned_one_stops_the_build_and_writes_nothing_of_it`
- outcome `refused-no-evaluation`: Stado names no evaluation alternative for potyczka; no release is made, Stado's refusal named; cause `unavailable`; test `tests/tools/release-refusals.mjs::with_no_evaluation_alternative_the_gate_plays_no_round_and_makes_no_release`
- outcome `refused-round`: the round failed or the page reported an error; the release stops with the journey's exit; cause `failed`; test `tests/tools/release-refusals.mjs::the_gate_plays_one_round_through_the_evaluation_alternative_and_releases_only_after_it`

### export-save
From `playing` to `exported` when the player presses Export save.
- outcome `exported`: a `potyczka-save-v1` file of the progress downloads; cause `success`; test `tests/progress/save-file.mjs::export_save_downloads_the_progress_in_play_and_a_blocked_export_changes_nothing`
- outcome `download-blocked`: the browser blocks the download (a site setting or a policy of the browser); the page cannot observe it, so the progress stays in play unchanged and the player is told nothing; the file is written from the progress in memory, so no read of storage can fail here; cause `success`; test `tests/progress/save-file.mjs::export_save_downloads_the_progress_in_play_and_a_blocked_export_changes_nothing`

### import-save
From `playing` to `imported` when the player picks a save file.
- outcome `imported`: the file's progress replaces the one in play and the race picker opens with it; cause `success`; test `tests/progress/save-file.mjs::import_save_keeps_the_progress_that_left_another_browser_and_refuses_a_file_that_is_no_save`
- outcome `refused`: the file is not JSON, names no save format, holds a count below zero or a race the game lacks; the banner says why and nothing changes; cause `malformed`; test `tests/progress/save-file.mjs::import_save_keeps_the_progress_that_left_another_browser_and_refuses_a_file_that_is_no_save`

## Class questions
### outcome-completeness
Every transition lists its success and each refusal; progress stays in the browser and leaves it only as a save file the player exports.
### human-in-flow
not applicable: no step waits on a person.
### every-variant
Every release carries the game, THREE.js and Glina's art at pinned versions.
### identity-model
A player is one browser's progress; a save file carries it to another.
### impossibility-after-attempt
not applicable: nothing in this feature is said to be impossible to automate.
### user-alternative-path
The player may export his progress and import it into another browser.
### observability
A release is served only after its gate played one round in a browser (`tools/release/one-round.mjs`).

## Decisions
- `stado-queue-release` [taken-by-session 2026-11-29] The game is released through `stado change submit` and Stado's site hosting; the GitHub Pages workflow is removed, and the release's gate serves the build and plays the race-battle-draft journey through the program `stado capabilities resolve evaluation --consumer potyczka` names. Why: decision D1 of plany-v2/potyczka/game, made up by an agent, not the operator; a push published untested.
- `three-in-release` [taken-by-session 2026-11-29] `three.module.js` 0.160.0, and the `MarchingCubes.js` addon Glina's anatomy imports, ship in the release under `vendor/three/`, the tarball checked against the npm registry's published sha512. Why: decision D2 of plany-v2/potyczka/game, made up by an agent, not the operator; the game loaded a foreign CDN without integrity.
- `save-file` [taken-by-session 2026-11-29] Export and Import save buttons; no account sync. Why: decision D3 of plany-v2/potyczka/game, made up by an agent, not the operator; the game has no accounts.
- `glina-pinned` [taken-by-session 2026-11-29] Glina's art modules and card art are taken at commit `6cfbc36f165e59079f43db8a2105a856264f2e21` (Glina 3.0.0) into the release's `glina/`, the game importing them from there; `web/art/` is removed. Why: decision D4 of plany-v2/potyczka/game, made up by an agent, not the operator; the copy had drifted. Debt: the committed card preview (`tools/card-preview/card_preview.svg`) must be redrawn with the tool once a build ran, as Glina's card art differs from the removed copy.
