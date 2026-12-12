# Obstacles

Anything that stopped or bent the autonomous run (from 2026-12-12), and what was done about it.
Items marked **for the user's end test** need the user's eyes or hardware.

## v15 (2026-12-12)

- **For the user's end test (looks):** railings (bars, glass, solid parapets), stair handrails, hip / shed / butterfly roofs and "Up to roof" walls were checked by geometry and rules, not for taste. Screenshots were taken of a hip roof on an L, a shed with a raised wall and a window in it, a butterfly, and the user's house with parapets.
- **Pitched roofs stop the walker in 0.25 m squares,** not on their exact slope (about 12 cm out at the roof's edge). Good enough to keep the walker out of the roof; exact slopes would need a sloped blocker in the walker.
- **The thin line at a raised wall's old 3 m top** was traced (by the worker, from a mesh dump) to the shed roof's end strip standing 7.5 cm proud when the roof is traced on the walls' outer corners, and fixed with a test. It was not looked at again on the exact test lot that showed it; the v15 reference house's raised wall shows no line.

## v16 (2026-12-13)

- **For the user's end test (looks):** arched and round openings, bent doors on curved walls, corner windows, louvres/boards/screens and joined shapes were checked by geometry, rules and a few screenshots (reference/local/shots/v16-*), not for taste.
- **Known limits (decided):** a facade layer has no return round a corner, cut shapes don't cut it, it runs past T-junctions, and around a corner window it simply skips the opening; screen panels are separate meshes (not instanced). A wall bent while it holds an opening at its end is still refused (a bent wall's ends are never corner ends). In a corner pair the inside corner faces are plain chalk.
- **Not run in a browser by anyone:** joined sets inside a repeat (tested by plan tests only); Plan and Elevation views of the new parts (they are camera views of the same meshes).
- **The reviewer-fix passes of v16 were not reviewed again;** they were checked by the reviewer's own attack tests (all pass but one whose last assertion counts stored walls, not the view) and by the browser done-criteria.
- **Open (v16):** when a corner disappears and a too-small window is moved along instead of shrunk, it is not checked against the opening next to it, so the two could overlap. Fix in a later nits pass (A13).
- **Orchestrator's own code edit (disclosed):** hotfix 2026-12-13, screen facade material (own copy, repeat wrapping) in src/features/facade/screenMaterial.ts with a test; and three test edits in v16 (older-house checks skip the v16 house).
- **Reviewer suspicions not proven (v16):** a window spanning a whole wall keeps only the moved end on a junction move; corner frames at mixed wall thickness don't line up through their depth (the glass does); an opening 0.5 mm short of a corner end by hand (now treated as at the end).
- **Reviewer suspicions not proven (v15):** handrail walker blockers on L, U and spiral stairs (only straight flights were walked); hip eave corners on very sharp spikes reach far out (overhang / sin(half angle)).
- **Browser pass on main after v16 (2026-12-13):** Screen and Louvres ↔ rendered (Screen found broken and hotfixed: 7975acf), arched double door, arch and round glass on a curved wall, a facade on a curved wall, the v16 house in Plan and Elevation, a real click on a joined planter (selects both) and a real drag (moves both). Cutaway in Orbit was not looked at.

## v17: inside the rooms, mansard, dormers (2026-12-13)

- **Found in the browser and fixed:** choosing Ceiling Flat blanked the app (a finish default made fresh on every read looped the picker); a default dormer never fitted a normal mansard (both faces too small), so the UI could not add one — dormers now shrink to fit where clicked; rafters ran through dormer openings.
- **Found by the reviewer and fixed:** moving a wall at a T junction healed a low wall and a full wall into one low wall (`sameFields` ignored `low`; `toRoof` added too); a save could load a low wall under a taller door (low now pulled up to the opening head); lowering a level left `low` above it.
- **Orchestrator's own code edit (disclosed):** a dormer's own roof may go down to 5° (was 15°), so low shed dormers save and load (`DORMER_PITCH_MIN`).
- **Limits:** the paint brush does not paint the flat ceiling or the beams (card only); cut shapes do not carve a flat ceiling; dormers have no size handles and no placing preview; a dormer may stand out over the overhang; the mansard's upper slab is thicker than the lower (deliberate, so the undersides meet); a shed restyle shrinks the front before trying a lower pitch; edits that bypass the roof commit (delete point, add point, wall smoothing) keep a dormer that no longer fits (not drawn, console note); a gable carrying dormers draws its eave and ridge edges upright instead of square to the slope; beams only on gable, shed and butterfly.
- **For the user's end test (looks):** mansard proportions, dormer looks on both styles, beams under an open gable, a low wall in a room, Niche and Shelf presets.
- **Not browser-run:** Plan/Elevation of mansard and dormers; walking up to a dormer in walk mode (unit-tested); Escape cancelling dormer placing.
