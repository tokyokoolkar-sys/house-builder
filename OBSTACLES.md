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
