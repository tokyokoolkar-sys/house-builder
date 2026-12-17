# Decisions made for the user

From 2026-12-12 the user handed the rest of the roadmap to an autonomous run. The orchestrator
grills the **advisor**, which stands in for the user's choices. Every decision it makes is listed
here (newest last) and marked "(advisor, for the user)" in SPEC.md, so the user can confirm or
reverse it at the end. Obstacles go in [OBSTACLES.md](OBSTACLES.md).

The user's own standing choices for the run:
- Push each version to `main` once it is verified (this redeploys the demo).
- Go through the whole roadmap. Visual taste and Part B's 20 FPS gate do not block the build;
  the user tests the visuals at the end and we iterate then.
- No budget cap, but lean: small models for workers by default.

## Before the run (confirmed by the user 2026-12-12)

- Floor-height glass is a sliding door for the walker.
- Break apart of a straight-up wall repeat stays refused.
- A wall meeting a locked wall still splits it; dragging a corner shared with a locked wall is refused.
- Save as part leaves hidden and locked objects out; a locked window moves with its wall.
- "Delete level · n locked" on the button.
- An added level may reach into the level above.
- The walker meets what cuts leave.

## v15: safety and roof freedom (advisor, for the user, 2026-12-12)

- Scope: railings (placeable, stair handrails, parapets), roof styles hip, shed and butterfly, walls "Up to roof". Dormers, mansard, joining shapes and openings (A9) wait for v16. If the hip roof's straight skeleton fails, hip ships for convex outlines only (logged in OBSTACLES.md).
- Railing: one new object, a polyline on a level standing on what is under it; kinds bars, glass, solid (a parapet); 1.0 m by default (0.3–1.5 m); drawn with a Railing tool or placed in one step by "Railing on free edges" on a floor, platform or flat roof (a one-off: the railings don't follow later floor edits). Railings ride platforms like columns, can be hidden, locked, copied and repeated, and always stop the walker.
- Stair handrails: none / left / right / both, 0.9 m over the nosing, following flights, landings and spirals; they stop the walker sideways. Default none.
- Parapet = a solid railing; "Railing on free edges" on a flat roof makes solid ones.
- Roof styles: shed (one slope, high side by edge), hip (one pitch on every edge, straight skeleton, any simple polygon; curved edges refused), butterfly (two slopes falling to a valley). Shed and butterfly reuse the per-side pitches.
- "Up to roof": any wall under a pitched roof of its level can rise to the roof's underside along its line (off by default); the roof stops drawing its own gable triangle only where such a wall runs along that end. Curved walls may be refused in v15.
- Save v11; older saves load unchanged; fingerprints must match.
- The neighbourhood challenge (D) is the last part of the roadmap, after C.
- The Railing tool's key is `N` (R was taken by turning and the roof ridge); in the toolbar between Shape and Measure; tool labels go icon-only under 900 px.
- "Railing on free edges" on a level's slab adds nothing in practice (rooms are closed by walls); use it on floors, platforms and flat roofs.
- "Railing on free edges" only fences edges that drop more than 0.6 m (a 5 cm porch gets none); a roof edge counts as covered only by walls standing on the roof.
- A shed's high side is picked with four buttons, "Edge 1" to "Edge 4" (named like "Overhang · edge N").
- A butterfly roof also fills a strip over each eave wall up to the slope (its eaves are its high lines, so the roof would float otherwise).
- An "Up to roof" wall only ever rises: its top is the higher of its own top and the roof's underside.
- The new roof styles use the fixed slope thickness, like gable (no thickness field).
- Hip roofs work on any straight-edged outline (no convex-only fallback was needed); an outline the skeleton can't solve disables Hip with a message.
- The walker stands on flat roofs (cut as the screen cuts them); pitched roofs stay non-walkable.

## v16: openings and facade (advisor, for the user, 2026-12-12)

- Scope: opening shapes, corner windows, openings in curved walls, a facade layer per wall face, joining solid shapes. Three tracks: openings, facade, join. Join is the first thing cut if a track slips.
- Opening shapes: rect, arch (with a rise, so segmental to semicircular) and round. No pointed arch (the user asked for simple and modern).
- An arch is a doorway for the walker only if its straight part (sill to springing) clears WALKER_HEIGHT; a round opening never is.
- Corner windows are derived, not stored: two openings that each end at the shared corner of two straight walls (60–150°), both glass or both bare, with equal sill and height, form one (no corner post, the glass meets). A "Corner" button extends an opening to the corner and adds its twin in one undo step; a sill or height edit on one applies to both; deleting one leaves an ordinary window.
- Facade layer: keyed by side like finishes (both faces may carry one); kinds vertical louvres, horizontal louvres, screen, boards; depth, spacing, member size, finish; it skips openings except louvres with "over openings" on; it follows its wall for hide, lock, copy and split; the walker meets it as one box per run of the layer's depth; on an "Up to roof" wall it may stop at the wall's own top in v16.
- Joining: `join?: Id` on solid shapes; members select, move and copy together and draw as one union with one finish; Break apart removes the tag; cut shapes cannot join; a failed union draws the members apart with the red edge.
- Save v12; old saves load unchanged; fingerprints match, plus a new reference house per version holding that version's objects.
- (v16 SPEC review) Corner ends: an opening may always end at a corner end (exactly two straight walls, 60–150°), paired or not; pairs compare world heights; an opening ending at a wall end stays there when the wall's length changes; "Corner" uses the nearer corner end and the twin takes the pre-extension width. Arch rise ≤ min(width/2, height). Holes are built with per-corner prism bottoms. Joined shapes hide and lock together; Cut takes a member out. Fingerprints include instance matrices; baselines live in reference/local/fingerprints.json.
- (v16 build) Screen walker box is gap + size (the panel's real thickness); louvres and boards use gap + depth. Screen panels are separate meshes, not instanced (the hole texture repeats per panel).
- (v16 review) A window whose end stops being a corner end (neighbour deleted, third wall drawn in, heal) is pulled back to the end margin in the same commit. A semicircle arch (no rise stored) stays a semicircle when widened until the user sets Rise. A round door in a file loads as rect. A join is per (id, level).

## v17: inside the rooms, mansard, dormers (advisor, for the user, 2026-12-13)

- Scope: "Ceiling: Open to roof / Flat" per pitched roof (Open is today's look); exposed beams on gable, shed and butterfly roofs while Open; low walls (0.3 m up to the level height); Niche and Shelf presets only if they work by hand first; mansard; dormers.
- Low walls are a new field `Wall.low` (exclusive with height, heightTo, toRoof); `wallTop` is not loosened (old files and tall walls keep drawing the same). Walls join only up to the lower top; above it the taller wall draws as if the low one were absent. Lowering below an opening's head is refused. A wall under 0.9 m does not count as a wall for "Railing on free edges". Low walls still split rooms.
- Flat ceiling reuses the per-room ceiling path for rooms wholly inside a Flat roof's outline; its finish is stored on the roof; it hides with its roof or when cutaway shows a lid; the walker never stands on it.
- Beams: rafters stop at the outer wall face.
- Mansard: keep the hip's faces; the height over each face's edge is two slopes (steep to the break, measured from the wall line, then shallow). Faces are triangulated before splitting at the break; the break line joins `roofCreases`. Switching to mansard pulls overhangs to at most 0.1 m. The lower pitch may go up to 75° (mansard only; default 70°), the upper uses the normal range (default 20°). Fallback: rectangles only after three failed reports.
- Dormers live in their roof (`RoofShape.dormers`), stored by `at` (the plan point of the front's middle); face and direction are derived (`roofFaceAt`). Valid when the whole footprint lies in one plane face, clear of other dormers; a roof edit that breaks this removes the dormer in the same commit with a toast. The window fills the front (only style and panes stored). The cutter cuts only its own roof; `roofSurfaceAt` ignores dormers; each dormer adds its own walker box. Drawn from the view. Fallback: whichever style works, on gable roofs.
- Split: phase A (Haiku, mounts three empty components in the roof card); roofs track (one Opus worker: mansard, then dormers); walls track (Opus: low walls); inside track (Haiku: ceiling, beams, presets).
- During the build (approved by the advisor, for the user, 2026-12-13): a dormer's own pitch is 5–60° (a low shed dormer); a dormer shrinks to fit where it is placed (front, then width) and on a switch to shed (pitch below the face's, then front); on load a wall's `low` is pulled up to its highest opening head, and dropped if that reaches the level height; lowering a level drops any `low` at or above it; walls heal only when `low` and `toRoof` match too; the Shelf preset is 5 cm thick (the save's minimum). For v19: a dormer front outside the wall line; try a lower shed pitch before shrinking the front.
- Mansard crash fix (advisor, for the user, 2026-12-13): the break split is plain arithmetic per triangle and the pieces are left unjoined (about 20 solids on a 10×7 mansard instead of 8); a dormer's fit is measured by convex clipping; any roof whose geometry still throws is drawn as its plain hip (or not at all) with one console warning, and a slope whose dormer cut fails is drawn uncut with a warning. Never a blank app.

## v18: furniture and fixtures (advisor, for the user, 2026-12-13)

- Own collection `doc.furniture` (save v14); sizes stored on every piece; `mirrored` for handed pieces; unknown kinds load as boxes. Not built from free shapes (furniture never cuts or joins).
- Catalogue of about 27 kinds as a data table in phase A; Indonesian mattress widths (double = 1.2 m); wall cabinet is its own kind (not a flag on a run); the shower is a 2.0 m tall body. Sizes editable on box-like pieces, fixed on sanitaryware. Kitchen runs straight; corners are two butted runs.
- Placing: Furniture tool on key F, back-to-wall snap (straight walls, low walls count) and a side snap to a perpendicular wall; R turns 90°; not attached to walls (moving a wall leaves furniture).
- "Does the room work": zones per kind; a Clearances switch, off by default; a piece's own zones show while placed or dragged; red for real clashes only (1 cm contact tolerance, plan and height together, flush sides drop their zone, tuck pieces exempt, door passages for doors and low-sill holes only); kitchen zones 0.9 m (NKBA walkway) not 1.07; nothing is blocked.
- Plan draws pieces whole from above (no separate symbol layer); the walker is blocked by bodies above STEP_UP; Paint ignores furniture in v18; finishes are existing TrimFinish kinds plus colour.
- Split: phase A (stronger worker: types, save, every per-kind site, kind table, plain-box tool and layer, card) reviewed before the tracks; then C geometry (Haiku), P placing (Opus), Z zones and walker (Opus); reference house v18.
- During the build (advisor, for the user, 2026-12-13): run 2.4 m and wall cabinet 1.2 m default widths; `base` 0..3 m; save drops a bad finish or marks; mirroring in the layer; the turn rule (snap decides facing, R adds a remembered turn per back wall); Z's readings of rule 10; **door passages redden bodies, not zones** (the first rule reddened a WC 1.18 m from the door wall); pieces picked by their body box; the ghost shows its zones.

## v19 (advisor, for the user, 2026-12-13)

- Two pushes: 19a drawing leftovers and nits (no save change), then 19b site (save v15), cut after 19a merges because removing the lot constants touches the drawing tools.
- Lot size moves into the doc (10–60 m a side, default 24 × 24, never smaller than what is built + 1 m).
- Ground areas are drawn floors with ground finishes (tested: floors outside the walls already work at 0, +0.3 and −0.6 m); no new collection. Fences are railing kinds (to 1.8 m); plants are furniture kinds with stated exceptions (no zones, no wall snap, trees to 8 m, trunk-only blocking, fixed colours).
- Slopes and ramps are not built in v19: the walker, blockers, cuts, fences, plants and the pointer plane all assume flat tops. Left open in ROADMAP.
- Curved floor edges in 19b (pools and paths need them). Bézier walls are a Curve mode of tangent arcs, not a new wall type; not editable as one curve.
- Rotated rooms: θ starts along the snapped wall; R / Shift+R ±15°.
- 19a as built (advisor, for the user): the five worker readings accepted (room turn kept across drags; sides shorten one at a time; semicircle allowed; a Makes chip click disarms a preset; round column u along the axis, flat roof edge seam at the first corner); Curve drags end free (no ray lock); quarter-turn tolerance 1e-6°.
- 19b additions (advisor, for the user): loading never moves an object because of the lot (the lot grows to fit); water is drawn only (stand on the pool bottom); floor bulges follow every roof-bulges site plus the floor-only readers; plants are vertex-coloured, picked by their mesh, and left out of clashes both ways.
- 19b phase A as built (advisor, for the user): files before v15 load on 24 × 24 with the old clamps (no fitting); v15 files fit by what the tools clamp (centres, nodes), never bodies; no +1 m margin; typed lot values round to 0.5 m and never go below the smallest; content past 30 m in a hand-edited v15 file loads in place.
- Hotfix (advisor, for the user): a railing's base may reach its level's highest roof top (level height + 1 + 0.5); an unreadable saved house is kept under `house-builder:doc-unreadable`.
- 19b tracks as built (advisor, for the user): a floor's bend handle is in edit mode (Tab), as a roof's; a railing base past its bound is pulled in on load, never refused; railing points snap to the lot's edges and corners on every level; a Site ground pick switches the Floor tool out of Void mode; Water picked off the ground arms height 0 (no sunk floor off the ground); a plant has no Finish, no zones, no wall snap, is picked by its mesh, is left out of clashes, and a tree blocks the walker by its trunk only.
- v20 adds two fixes found in v19b (advisor, for the user): "Railing on free edges" finds no edge on a flat roof with the default 0.3 m overhang (it reads the drop under the slab's underside), so the button does nothing on an ordinary roof; a parapet does not follow its roof when the level's height changes.

## v20 (advisor, for the user, 2026-12-13)
- Parapets first, as their own track: a parapet stands on the slab's drawn edge; it follows its roof's top. Widened after the first build: any railing at the roof's top, on or inside its drawn outline, is its parapet. The drop is read outside the slab's visible rim, so roofs on walls up to 0.3 m thick find their free edges.
- Scale: numbers before code. Budget: load <= 3 s, commit <= 100 ms, drag frame <= 33 ms. Measured on a 40-room house: everything inside, so no scale code. The heaviest commit measured, moving 240 objects at once, takes 34-57 ms on a production build. Tablet speed goes on the user's end list.
- Touch: tablets >= 768 px, finger only, no phones. Mouse behaviour unchanged; branch on pointerType.
  - Buttons Done, Back and Cancel show whenever a drawing tool is armed, for everyone; mouse gestures unchanged. Cancel while placing. The selection card already has Delete, Duplicate and Rotate.
  - Sticky toggles: Add (Shift, at the two selection sites only) and Pick (Alt, paint). No "No snap": snapping has its switch already.
  - A second finger cancels the first finger's gesture; no stray points from a pinch.
  - Remove a point in edit mode: tap the node to pick it (its own state, not hover), then Delete. A long-press does nothing.
  - Placing: a tap places, from pointerdown; press and drag shows the ghost and places on release.
  - One shared click-slop helper: 10 px for touch, 4 px for mouse. Handles and reach about double while the last pointer was touch.
  - Camera: two fingers always zoom and pan. One finger never moves the camera with a tool other than Select armed or on an object or handle. Orbit with Select: one finger on empty ground turns the view. Plan and Elevation keep one-finger box select.
  - Build order: the slop helper and a last-pointer store first, alone; then the HUD track and the camera and gesture track.
  - Deferred and logged: typed sizes, Shift-constrain, fine arrow steps, tooltips.
- Fix pass after review (advisor, for the user, 2026-12-13):
  - A Turn button (R) for opening, furniture, roof, wall and room, since R had no touch path.
  - One capturing click guard on the canvas stops a finger's click after a two-finger touch, so a pinch never selects.
  - A finger's picked point clears when a mouse or pen presses, or when the selection changes.
  - Double-taps pair only taps on the canvas; a finger finishes a railing by double-tap alone.
  - Copy, paste and select-all stay keyboard-only (deferred).
  - Push only after a scripted touch pass on the final merge: one-finger turn, tap a point then Delete, a finger drag on a handle.


## v21 visuals, part 1 (advisor, for the user, 2026-12-13)
- Order: measure first; then materials, sun and glass in WebGL, each pushed; the research note; WebGPU and raytracing only as a spike on a branch. The roadmap's "stop and decide" is the user's call and goes on their end list with numbers.
- One "Look" setting, Classic or New; Classic is the default on main until the user has compared them. Plan and Elevation stay Classic.
- No texture or HDRI downloads without the user's yes: normal maps come from the code-drawn patterns, and the environment is rendered from our own sky. drei's Environment presets fetch from raw.githack.com at runtime (checked in node_modules), so they are not used. Poly Haven is on the end list as a yes or no.
- Budget: the New look may cost at most twice Classic's render work on the 40-room house, median and p95 (frame intervals are capped by the 180 Hz display, so work is timed, not frames).
- Glass is one material with presets (tint, roughness, pattern none/ribs/blocks/hammered, size); reeded is narrow ribs, patterned is hammered. Classic draws all glass as today.
- The sun: latitude and north in the doc (save v16), time and date in UI settings; New's default time gives about Classic's sun direction; the shadow camera fits the house, not the lot.
- Light fixtures are their own later track; they need no save field, since an unknown furniture kind already loads. This departs from the advisor's "fixture kind in v16" for that reason.
- postprocessing 6.39.6 has no WebGPU support (checked in node_modules); three 0.187 has its own WebGPU post nodes (Outline, DepthOfField, SSGI, SSR, TRAA, Denoise), so a WebGPU spike means rewriting outlines, blur and tone mapping on those. SSGI is screen-space, not raytracing.
- Glass, revised after review: the twice-Classic budget is for the whole New look, not one feature. Transmission at half resolution (CPU 5.7 ms, GPU 5.1 ms on the 40-room house) is used only when the house has a patterned or rough pane, so most houses pay nothing; clear glass stays opacity plus reflections. The roadmap's reference picture (the garden warped through glass blocks) needs it. Known limit, from three's source: the transmission pass draws only the background and opaque objects, so water and clear glass behind a patterned pane are not seen through it (the glass brief decides how water draws in New). Checked on 5202 with a transmissive pane: the selection outline, focus blur, the cutaway and Walk draw correctly, no console errors.
- Panes up to 12 x 6 draw solid bars on a narrow opening (0.3 m at 12 across, checked in the browser); panes are drawn only as many as fit at 7 cm each (SPEC 21p).

### v21 part 1, merge review (2026-12-13; the first item is the advisor's, the last two orchestrator proposed, advisor accepted)
- Accepted as built: New roughness/metalness on painted and metal trim; three's `Sky`; the Diorama `scenery` flag.
- Normal-map strength stays per canvas pixel. Reason: every pattern draws its edges about 1 px wide at any canvas size, so the Sobel slope is already per edge; scaling by pixels per metre would make large canvases differ more. The user tunes the table at the end.
- The film grain (`Noise`, soft light 0.4) stays in New: it is Classic's own; it only shows more on New's cool sky (pixel-to-pixel step 20 in New, 18 in Classic).

## v21 B5: indirect light and caustics (advisor, for the user, 2026-12-13)
Source: RESEARCH-B5.md (a research agent's note; its three.js claims checked against the installed r187, its three-mesh-bvh and gpuweb citations checked at their repos). B5 is done with gaps: Lumen, SVGF, ReSTIR GI, Jensen and Wyman-Davis were read only as abstracts or summaries, not in full. That does not change the pick: each rejected method needs rays per pixel plus a denoiser, a harder ask than probes.
- Indirect light, candidate to test (not chosen until measured): DDGI-style probes, one grid per room, traced in WebGPU compute over three-mesh-bvh's `BVHComputeData` (unstable API, three r185+). Pass line: every probe refreshed within about a second of an edit while holding 20 FPS (the scene is static between edits).
- The main path is the fallback: WebGPU is never the default, so three's baked `LightProbeGridWebGL` (in r187's examples) is what the demo would show. Measure first (bake time on the 40-room house, programs on mount, light leaking through a party wall); if the bake cannot be spread over a couple of seconds or leaks are plain, log it to the end list and do not build it.
- Caustics: a light cookie per window, generated from the pane's own height fields (`features/glass/patterns.ts`). A direction only, the research agent's own design, untested; no work before B8.
- three-mesh-bvh is a new dependency: only on a spike branch; the yes/no goes on the user's end list beside the WebGPU decision.
- B4 (advisor, for the user, 2026-12-13): the WebGPU trial is merged behind `?renderer=webgpu` and is never the default; B4 is "trial done, port not done" (WEBGPU-TRIAL.md). The port list goes on the user's end list with the WebGPU decision.
- B6 is a measurement only (two numbers on a branch with three-mesh-bvh, never merged); B7 and B8 are not built.
- B6 measured (2026-12-13): the GPU BVH is current again about 0.12 s after a wall move, and rays trace at about 47 million per second on the 40-room house. DDGI-on-WebGPU passes its gate on this machine; it is still not built (B6 was a measurement only), and it depends on the WebGPU decision and the three-mesh-bvh yes/no on the user's end list.

## v22 presenting (advisor, for the user, 2026-12-13)
- Orchestrator proposed, advisor accepted: three tracks (projects, names/areas/dimensions, reference image); room names pinned by a point; net area to one decimal; automatic dimensions only; the reference image kept out of the house file; WebGPU breakage of new plan lines accepted (trial only).
- Advisor decided: projects first and alone; project 1 stays at `house-builder:doc` (no copy); per-tab project id; import opens a new project; dimensions a switch, off by default; the image in IndexedDB; print/PDF, scale bar and north arrow not built (end list). The SVG/PNG plan export I proposed is not in the advisor's tracks; left out and put on the end list (my reading, not the advisor's words).
- 22a as built (advisor, for the user): accepted startup writes nothing; new projects write their key at once; switches refused after a failed save; held saving for an unreadable house whose copy failed; a second unreadable copy kept beside the first; a newer index never written. End list: a duplicated browser tab shares its project (last writer wins, as before v22); a project whose save keeps failing cannot be left except by Export then delete; two tabs changing the list in the same instant can lose one list change; an index row with no stored house opens an empty lot.

## v23 neighbourhood challenge (advisor, for the user, 2026-12-13)
- Generated, not hand-placed: the site holds street sides, a seed and the wind; roads and neighbours are derived, never stored as geometry (save v18).
- Roads straight on one or two sides (adjacent = junction); neighbours plain clay boxes of one or two storeys, flat or gable, one material, one merged mesh, never selectable or clashed; kept out of the shadow fit.
- Sun and wind as a Plan site diagram (solstice and equinox sunrise/sunset bearings, wind arrow); the live sun is unchanged.
- The challenge is a "New challenge" project with a brief card; no scoring.
- Tracks: 23a (types, save, generator, site card) first and alone; then 23b (scene) and 23c (diagram, challenge start), together only if their files are disjoint.
- Numbers I chose for the brief (road 8 m, neighbour setbacks and sizes, 34 m extent, 120 m cap): mine, not the advisor's; the user may tune them.
- Process note: 22b and 22c were merged without the advisor call and without a reviewer; the advisor caught it, the reviewer ran afterwards, and its findings plus a scale-click bug found in the browser are fixed in v22d.
- (advisor, for the user, 23b) The far plane follows the street: max(250, max distance + extent diagonal + 20). Plan's widest = max(lot widest, 1.2 x extentSpan x max(1, aspect)); the 300 m view on a 60 m lot is accepted. Elevation hides neighbours.
- (advisor, for the user, 23c) Challenges are numbered among themselves; the switch is "Sun & wind" after Image; the brief card shows only with a context.

## v24: what the Optical Glass House needs (2026-12-13, advisor, for the user)
- The user's rule (2026-12-13): where the builder can't draw the house as its facts and drawings show, add it to the tool. The line drawn: building elements shown in the drawings get built, with new features where needed; furnishings and moving parts (the metal curtain, the lift car, cars, the water) do not.
- A trial house showed the open court, lawn upstairs, the 3.5 m U stair and the 5 m garage door already work. Three features: rectangular glass blocks with a joint (24b), a wall that hangs (24c), a clear glass floor (24d).
- Levels 3.3 / 3.3 / 3.9 put floors at 0, 3.5, 7.0 and the stack top at 10.9, so the screen is one ground wall from 2.3 to 10.9 (`heightTo` the top level).
- No rest room between floors: ArchDaily's large section shows three clean storeys; the "rest room" read from Dezeen's small section is the first-floor WC beside the lift. (A fourth level there would also have stopped the main stair.)
- Hanging threshold 1.8 m (= the walker's height), so "the walker passes under", "dashed in Plan" and "bounds no room" agree; every wall saved today stays below it.
- The reader pulls a too-high wall base in for every save version rather than refusing it.
- 24a merges to a `v24` branch; main is pushed only when 24b-24d are in, so a half-finished glass floor never reaches the demo.
- North about 339 degrees, approximate (the two published drawings disagree by 21 degrees).
- Glass blocks (24b) show only in the New look; Classic stays exactly as before (v21 rule 1). On the end list for the user.
- The screen is the hanging wall with one 8.6 x 8.6 m glass opening (blocks 235 x 50, 6 mm joints); checked: allowed, and it round-trips.
- 24d (advisor, for the user): a walker now stands on any drawn upper floor laid over a void, matching what is drawn (before, it fell through the drawn floor).
- 24c (advisor, for the user): `outsideSide` also looks at the levels a tall wall rises into (rule H9), which reaches tall `heightTo` walls without a room on their own level; checked unchanged on all 110 reference walls.
- 24e (advisor, for the user): the Optical Glass House stairs are two stacked U stairs at 0.9 m in the published stair hall, ends facing east; the ground store has no walls (no wall may stand under a flight) and is part of the hall; the ground stair has no railing (its hole is filled by the stair above). The house's own test asks for at least 0.6 m clear at each stair's foot and top.

## v25 (advisor, for the user, 2026-12-13)
- The five walk and stair gaps from the Optical Glass House become v25 (user: "Yes, v25 gaps").
- D1 0.6 m clearance at a stair's foot and top, a warning in the selected stair's card only; D2 split-house's top warning stands; D3 the Optical Glass House store returns as low walls under the flight; D4/D5 deferred; D6 going 0.23-0.30 m (UK private stair); D7 glass blocks are fixed glass unless set to Sliding. Checked: the user's house has 7 floor-height glass openings, none with the blocks pattern, so D7 does not change it.
- V25 narrowed (advisor, for the user): a lower stair's hole railing leaves out only the stretch along the foot edge of a stair standing on the level above, not everything inside that stair's footprint. Why: in the Optical Glass House both stairs share one footprint, and the wide rule left the ground stair with no railing at all.
- V13 readings (advisor, for the user, as the v25d builder built them): a step off a platform is a drop; the stair's own footprint is floor; hidden columns and stairs block the end zone. Why: without the first two a stair onto a platform could never warn and every spiral would read "No floor" at its top; the third treats hidden things as hidden walls already are.

## Roof flush with walls (user's call, 2026-12-13)
- A flat roof edge takes the outer face of ANY wall of its level along it (longer than its own thickness), not only walls covering half the edge (reverses the user's call of 2026-12-07). A curved edge takes the face on its outward side. The terrace rule (a wall of the level above on half the edge or more) keeps its half.
- (advisor, for the user) A pitched edge with no wall under it keeps 0.075 m for now; pitched roofs on walls of other thicknesses and the roof snap to wall faces are fixed next (R2, R3).
- Roof points catch a wall's centre line along its whole run; only the outer face of a wall with an outside is offered, and only to a pointer beyond it (advisor, for the user, 2026-12-13). Why: the snap reach is wider than a wall, so a face catch from inside the room put roof points 7.5 cm off the line edgeSupports reads.

## R2 pitched roofs on walls of any thickness (advisor, for the user, 2026-12-13)
- Pitched edges take the outer face of the wall that holds them; an edge with no wall keeps 0.075 (the drawn line + half a plain wall), unlike flat roofs. Why: pitched eaves are meant to sit on walls; dropping an open eave to the line would change porches.
- An upstairs wall over a held edge wins: that edge stays 0.075, so a pitched roof never reaches further into the room above than today.
- The plane lifts with the wall face (the senior measured that keeping it z-fights at 0.30 and lets the wall through at 0.40+).
- Mixed eaves keep one pitch; the ridge moves toward the thicker wall and rises.
- Gable end pieces take the holding wall's inner face, so they are as thick as the wall below.

## R3 corners (2026-12-13)

- A sharp walled corner clears the walls by the smaller overhang plus proud (advisor, for the user).
- At a three-way junction only the two edge walls count; the third wall's end may poke past the roof (advisor, for the user).
- The three corners already off the slab on main (85 degrees, overhangs 0.5/0.3/0; 60 degrees, overhang 1.3, both windings) stay pinned as they are (advisor, for the user).

## v26 end list (2026-12-13)

- The user chose "fix the end list" over the WebGPU port and a visual pass.
- Accepted (advisor, for the user): a platform higher than a step in a stair's end zone is a blocker; the outer handrail goes round an L/U landing and the walker reads rails at 0.04; a spiral upstairs takes its railing stretch; the cottage and Optical Glass House frames move; north wraps; pendants drawn at least 0.3 m above the floor; a repeated ceiling fixture moves level only when it lands on a level's floor; the parapets -> surface import loop stays (it runs through core/levels and roofs).
- v26 review (Opus, no defects), accepted (advisor, for the user): a platform drawn under an existing stair's foot now warns "Tight at the foot: 0 m clear" (the wording is on the end list); a raised platform where a stair arrives warns at the top (the stair cannot arrive on it); hidden platforms block, as hidden walls do.

## v27 WebGPU port (2026-12-14)

- The user chose "Start WebGPU port".
- Scope (advisor, for the user): the four broken pieces (tool lines, sky, outline, GPU meter) plus seeing every "expected, not run" row of WEBGPU-TRIAL.md; stays behind `?renderer=webgpu`, never the default. Why: main deploys to the architect's demo, and WebGPU shows no speed gain at the display rate. Making WebGPU the default goes back to the user, with the numbers in WEBGPU-TRIAL.md.
- No three-mesh-bvh in this round (none of the four needs it; DDGI is its own decision).
- Same look as WebGL is the bar (ROADMAP B4): the WebGPU grain copies postprocessing's soft-light formula as it is, even where it looks odd, and the node sky's clouds stand still as WebGL's do.

## User's calls before leaving (2026-12-14)

- The user: make WebGPU the default renderer.
- The user: go through the whole remaining roadmap alone (WebGPU default, then indirect light (DDGI), then caustics), the advisor deciding for the user, each verified step pushed.
- The user: new dependencies are allowed whenever they make the work easier; three-mesh-bvh yes; Poly Haven CC0 textures and HDRI downloads yes.

## v28 WebGPU default (2026-12-14)

- The user's call: WebGPU is the default. Amends B4 ("never the default") and v27 ("stays behind ?renderer=webgpu").
- (advisor, for the user) Fall back to the proven WebGL path, not three's WebGL 2 backend: probe for an adapter before the app loads (4 s timeout); reload on WebGL if `init()` fails; `?renderer=webgl` is the escape hatch to hand to anyone whose tablet or browser misbehaves.
- (advisor, for the user) A "Preparing the 3D view…" notice while the first scene compiles, rather than a blank canvas.

## v29 bounced light: the shipped probe grid first (2026-12-14)

(advisor, for the user) Before any custom DDGI tracer, measure three r187's own `LightProbeGrid` (WebGPU) / `LightProbeGridWebGL`: baked cubemap probes, L2 SH, added as a `Light`, with ranged bakes (`start`/`count`). It is RESEARCH-B5's first step and keeps WebGL and WebGPU looking alike. A spike only: in-browser measurement in dev, nothing merged until it passes. Pass lines, written before running:
- Leak: inside a sealed, windowless room in full sun (camera inside, New look, 14:45), the grab-grid mean with the grid on minus off is at most 2 (of 255).
- Refresh after an edit (40-room house, probes at about 1 m): the probes near the edit are current within 1 s, baked in slices so no frame gap exceeds 50 ms.
- Refresh on sun release: the whole grid current within 3 s, same frame-gap limit.
- Steady cost: frame time with the grid on within 1 ms of off.
- Look: next to a coloured wall the floor takes a measurable tint (cell chroma shift of at least 3 toward the wall's colour), and overall brightness changes by at most 10% once the ambient that the grid duplicates is reduced (the grid also sees the sky, so the hemisphere light is the first candidate to drop).
Reading: leak and refresh pass, then build it for both renderers; leak fails, then retry with one grid per room; still failing, or refresh fails, is the recorded reason for custom DDGI, with the spike's images as its reference.

## v29 decision: ray-traced DDGI on WebGPU (2026-12-14)

(advisor, for the user) The probe-grid spike closed the baked route (OBSTACLES "v29 probe-grid spike"): room-fitted probes stop the leak and give real colour bleed, but rebaking 40 rooms takes 17.8 s against the 3 s line, and even with no overhead it is 3.3 s of work. Build DDGI traced over three-mesh-bvh in WebGPU compute.
- WebGPU only; WebGL keeps today's lighting.
- When on: hemisphere off, the environment gives reflections only, the probes give all diffuse ambient, the sky comes from rays that miss.
- A Look switch, off by default. Which default to ship goes at the top of the user's end list.
- Indoors about 35% darker than today is by design (light only enters through openings): the brightness line in "v29 bounced light" now applies outdoors only.
- Build order: a throwaway on the v21 box (leak at most 2, inside and tint against the baked reference 103 / +9.2), then the 40-room house (edit refresh within 1 s, sun within 3 s, frame gaps under 50 ms, steady cost at the user's canvas size), then the switch, night, view toggles and off-parity. Nothing merges before stage 3 passes. The compute kernel goes to an Opus worker, with the reviewer on the diff.

## v29 ship decisions (2026-12-14)

(advisor, for the user) Bounced light (DDGI) ships on main behind a "Bounced light" setting in the Sun popover, WebGPU only, **default Off**, so the live demo looks exactly as v28 unless a visitor turns it on.
- Edit refresh: closing a room settles at 1.01-1.05 s at a real ~22 FPS, about 50 ms over the 1 s line, as in 1c. Accepted; SPEC rule 8 states the measured figure. On the end list.
- Shimmer and idle noise: the line is now relative, On at most Off + 0.1 on the same run, because Off itself reads 0.42 in the test browser (drag On 0.40-0.48 against Off 0.41-0.42; idle 0.37-0.43 against 0.34-0.42). Passes.
- Night: with the setting On, rooms with no lamp lit are near black, and outside the house is dark too (three's sky has no night light; v28's night is its hemisphere fill). Shipped with the default Off; at the top of the end list beside the default question (a night sky term, or keeping part of the hemisphere fill).
- Fresh On: one frame of 44-50 ms (three-mesh-bvh's cluster-tree build in one call). Accepted; no margin on a slower GPU; end list.
- Plan round trip: passes as no worse than v28 (83-104 ms On against 88-99 ms Off; v28's own return to Orbit has the long tasks).
- GPU cost: the browser figures sit at the display's frame interval, so they read as "within one frame"; the +2 / +3 ms lines rest on the Dawn compute-only figures (steady 2.0 ms, worst fast window 3.4 ms).
- Left on the end list from the reviews: HMR in dev can leave a dead material class until reload; a compile that never settles keeps its copies; a dragged fixture's lamp window follows the drag uncapped; the "Bounced light" label wraps onto two lines.

## v30 caustics: route and scope (advisor, for the user, 2026-12-14)

- Spike first (worker, branch `v30-caustics`): three r187's `shadowMap.transmitted` plus a glass material's `castShadowNode`, the pattern taken from the pane's own height field. Four checks decide it: opaque shadows behind a casting pane survive; the global flag costs nothing and changes nothing with no glass casting; the sun map resolves each pattern's period (at least about 4 texels); and whether lines can brighten above 1. If the first or third fails, the fallback is a glass-only sun-space cookie target.
- WebGPU and New only; WebGL and Classic unchanged.
- Only patterned panes (ribs, blocks, hammered) cast. Plain glass stays a non-caster, so a house without patterned glass draws exactly as v29 (the off-parity line).
- The pattern is a cookie fixed at the pane, with no focusing with distance. This amends B5's "caustic mapping" wording.
- Tinted light through tinted glass is not in this stage.
- The DDGI traced set must not take casting panes (no sealed rooms behind windows): a test either way.
- Spike result (8388a98, not merged): the `transmitted` + `castShadowNode` route is dead. A casting pane takes the sun map's one depth layer, so the shadows of things standing in its patch vanish (a column's 14.3 went to 0), and every edge inside the patch loses its PCF softness. At the app's 1-4 cm sun texels, the default 3 cm and 0.5 cm patterns alias or average away. The flag itself is free (parity and GPU within noise), but it can only be set at renderer creation.
- Gate result: is a well-resolved cookie visible at all? Measured with a 2.7 mm sun fit on v21's west wall at 14:45, against plain glass, the grain being 8-9 per pixel:
  - ribs at 0.03 with an ideal point sun: clearly visible (amplitude at the period 4.8-6.7);
  - the same ribs with the real sun's blur at a 2.4 m throw: about 1% of the floor (1.5-1.9), under the grain, and by eye the same as plain glass;
  - blocks at 0.03 and at v21's own 0.19 m, and hammered at 0.03: nothing measurable;
  - the patch mean moves at most +2 on 165-175 (direct sun is only about 19 of 163 on a tone-mapped floor).
- **Decision (advisor's rule, for the user): caustics are not built.** Not visible at default sizes: with the real sun (0.53°, a 2.25 cm blur at a 2.4 m throw) 3 cm ribs keep about 30% of their contrast, under the film grain. Larger ribs, or floor near the pane, probably would be visible (computed from the box blur, not measured): ribs of about 5.4 cm keep about 70% and 7.4 cm about 85% at 2.4 m, and the default 3 cm ribs keep about 85% at a 1 m throw. The blocks result says little: the test cookie was 1.00 over 90% of a block tile by construction, so "blocks do not read" is the cookie model, not the glass. The branch `v30-caustics` (two URL switches) stays unmerged. On the end list: caustics would need a sharper sun (a smaller sun disc than the real 0.53°), bigger patterns, or less film grain, each a look decision.

## v31 photo textures (Poly Haven, B1): scope (advisor, for the user, 2026-12-14)

- Opt-in: photo textures are New look only, behind a per-browser setting that defaults to the drawn finishes, as Bounced light does. Off-parity: the default draws exactly as today, and Classic fetches no texture bytes.
- Colour stays in the finish: each diffuse map is normalised to a neutral detail map (mean about 1) and multiplied by the finish's colour, so the user's colours and NATURAL still tint, and old saves load unchanged.
- No HDRI: the sky must follow the Sun popover, and bounced light's missed rays read that environment; a fixed HDRI can do neither (end list).
- No parallax in this stage: diffuse and GL normal maps only.
- Spike first (brick wall, oak floor, one roof kind) on a throwaway branch: bounce colour and tint with photo maps; no frame over 50 ms when maps arrive (bounced light stays engaged); WebGL against WebGPU parity in New; real-world tile sizes from Poly Haven's asset info; side-by-side pictures against the drawn finishes (stop if photo is not plainly better on all three); bytes per kind and in total, fetched lazily per kind in use. Binaries stay in a public repo's history for good, so only what ships is committed.
- Downloads use a generic client name; a manifest of asset ids and the CC0 licence sits beside the files. Kinds with no good match (membrane, lawn, water, glass) keep their drawn patterns.
- Build round (397b215) results and two decisions (advisor, for the user): the brightness line failed because Poly Haven's brick and shingle `nor_gl` maps carry a mean tilt of about 5° and 9°, which makes the roof swing from −14% to +24% with the hour. **The normal maps are re-centred** so their mean normal is +Z (SPEC rule 3 amended). The tint line "at least 9 with photo brick" was wrong: 9 belongs to a plain red wall and drawn brick itself scores 6.2. The line is now photo brick within 0.4 of drawn brick, and photo textures carry their exact mean so bounced light's albedo reader doesn't under-read them.
- Fix 3 (c017da7, advisor, for the user): **New's drawn normal maps are now filtered** (Linear / LinearMipmapLinear) for everyone, whatever the setting. The drawn maps were Nearest and the photo maps linear, so swapping one for the other mid-compile broke WebGPU pipelines and left brick and oak undrawn (OBSTACLES "v31 photo textures"). The other options were rebuilding the material on the swap or making the photo maps Nearest; their costs (a hitch on arrival, shimmer) were expected, not measured. Cost: a small look change in New with the setting Off. Grab grids against main stay inside reload noise at four poses, and mortar joints on a grazing wall are about 1.5% softer in local contrast (7.45 vs 7.57). Classic is unchanged. Before the fix, 11 of 48 loads and 3 of 5 Bounced light runs had pipeline errors (those all at load); one load showed the walls missing. After it, 0 of 75.

## v32 raytraced glass (B7): measure first (advisor, for the user, 2026-12-14)
- B7 was never dropped, so it is in the "whole remaining roadmap". It starts as a throwaway spike, as v30 did: no build brief until it passes.
- The spike tests only what today's glass cannot do: a second glass layer seen through a pane, things off screen seen through or reflected in glass, and the house's own reflection in its windows. It uses the Optical Glass House (the roadmap's reference picture) and the 40-room house.
- The main risk is that a traced ray's hit is shaded more plainly than the screen image today's transmission samples. That is measured first: the view through a pane must not look worse than now.
- Frosted glass stays on today's path, so no denoiser is needed in this stage.
- Stop, and record it as not built as v30 was, if the side-by-side pictures are not plainly better or the whole frame cannot hold 20 FPS with Bounced light On.
- If it passes, the build is opt-in and default Off, WebGPU and New only; with it Off, no extra pipelines are built. The pass lines include undelayed cached loads and setting switches from round one (the v31 lesson).
- Result (advisor, for the user, 2026-12-14): **not built.** The spike (local branch `v32-glass`, 615cb87, `?rtglass=1`) traced reflection and refraction rays per glass pixel over its own BVH. It took the screen's colour where a hit was visible and otherwise shaded the hit as bounced light does.
  - **What was better:** the house's own wing shows in a window; a pane behind a ribbed pane shows; things behind the camera are reflected; from inside the Optical Glass House the block screen visibly bends the street. All of these are subtle.
  - **Why it stops:**
    - The headline view, the Optical Glass House from the street through the block screen, is not plainly better: darker, smeared into horizontal streaks, and the court is harder to read.
    - 7-18% of the glass is shaded from traced hits as flat colour, plainer than today.
    - Each Bounced light switch with it on gives one 1.4-2.3 s frame.
  - **Cost:** about 27 ms GPU when the glass fills the frame on an RTX 3060, against about 1 ms today. The 20 FPS line held on a quiet GPU (worst p95 35 ms) and failed only with another program loading the GPU (p95 70-85 ms).
  - **Partial build (reflections and glass behind glass only) not taken now:** making traced hits no plainer than today needs textured hits, one shared BVH and no rebuild on the switch, which is most of a full stage. Glass thickness (ROADMAP 7a, later) also changes the refraction. On the end list.

## v33 parallax (POM) spike, then glass thickness (the user's call, 2026-12-14)
- The user's order: a POM spike first, then glass thickness (ROADMAP 7a).
- POM was in ROADMAP step 1 and left out of v31. three r187 has only a one-step `parallaxUV`, so the occlusion march is our own TSL. It is tried on the photo brick, shingle and oak with Poly Haven's Displacement maps, opt-in behind the photo setting. Silhouette POM is left out: on a house it shows only at corners, reveals and the roof edge.
- True displacement stays decided against for now: WebGPU has no tessellation stage, and dense or subdivided meshes would make bounced light's BVH rebuild after each edit much heavier. Only if POM falls short somewhere specific (the roof edge, for example) is a narrow test tried.
- Spike lines (advisor-style, set by the orchestrator): plainly better at grazing and close poses; GPU cost at most +3 ms on the 40-room house and the Optical Glass House at a standing pose; no swimming or stair-stepping when the camera moves; the v31 pipeline lines (undelayed cached loads, setting switches) from round one.

## v33 result: POM measured, not built (advisor, for the user, 2026-12-14)
- The spike (local branch `v33-pom`, commit aac86cd, behind `?pom=1`, WebGPU only) passes on cost and safety but fails the look line, so it is recorded like v30 and v32.
- Look, judged by the worker and by me on the same picture pairs:
  - plainly better on brick at a grazing angle within a few metres of the camera (the bricks stand out from the mortar beds), and on shingle seen up the roof from the eaves;
  - about the same along the rest of a grazing wall, at noon and at orbit (faded out past 16 m by design);
  - only a little better at a close standing pose, which is a line it had to pass plainly;
  - the shingle butt edges show small notches at the most grazing roof view; 3 refinement steps did not remove them;
  - oak looks worse (faint ripples across boards that are flat in reality).
- Cost passed easily: +0.04-0.27 ms GPU on the 40-room house and the cottage (the line was +3 ms). The Optical Glass House was not measured: the brief named the cottage instead. It does not change the verdict, which rests on the look.
- Safety passed: 10 cached loads, 5 Bounced light and 5 Photo switches with 0 errors and every surface drawn; albedo for bounced light unchanged; WebGL untouched. POM adds 4-7 render pipelines per page.
- Found on the way: Bounced light's compile-ahead copies materials with three's `clone()`, which drops node fields, so a material with custom nodes gets its real pipeline built synchronously at the switch (one 170-285 ms frame). Any later custom-node material needs its nodes carried onto those copies.
- Left for the user (END-LIST): a partial build on brick and shingle only. Self-shadowing was never tried; it is the change most likely to make the relief read at normal poses.

## v34 glass thickness (the user's answers, 2026-12-14)
- The user took all five recommendations: openings only; presets Thin 1 cm (old saves), Single 6, Laminated 10, Double 24, Triple 44, Block 80, Custom 4-100 mm; double and triple as separate panes with a dark spacer; set in the opening's card, new openings take the last one used (Double first); old saves load at 1 cm; thicker glass bends light more.
- The app has no multi-selection of openings, so "applies to every selected opening" means the one selected. Told the user.
- Mine, inside those answers: the unit is never deeper than the frame minus 1 cm (air gaps shrink first); arched and round windows get panes but no spacer; glazing bars deepen to show on both faces; "last used" lasts for the page, not across reloads; the transmission thickness follows the thickest single layer, not the whole unit, since each pane is its own slab. See SPEC "v34".

## v34 result: shipped (2026-12-14)
- Built on `v34-glass` and fixed in one round after a review: a held unit goes only to the fill it was pasted with, a pasted door keeps its own unit, both halves of a corner window fit to the shallower frame, the ghost shows the unit it will place, bent openings have no Thickness group, and clear glass keys its material by pane count only. Two weakened tests were restored.
- Verified by me on merged main (bundle App-D4ZDcQgT, after the fix round): typecheck and lint clean, 466 files and 5442 tests pass. The user's own house (a version 6 save) draws as main within reload noise, with equal pipeline and program counts and no errors, on WebGPU New and Classic and on WebGL. The card works (Triple, Custom). Placing a window with the tool on WebGPU and WebGL gives it Double, with no errors, and undo and redo work; the first hover's worst frame equals main's (63 / 93 ms against 64 / 91 ms). 10 cached loads of the all-Double cottage: 0 failures; 5 Bounced light switches on the all-Double 40-room house: 0 errors, worst frame 33 ms.
- The worker measured, on the build before the fix round: old saves draw as main; double, triple and block are as clear and tinted head-on as one pane (within 0.05/255); at most +0.39 ms GPU, close to a window; no pipeline errors over 10 loads and 5 Bounced light switches; no frame over 50 ms at the switch; the spacer adds no pipeline.

## Bounced light: probes half a metre apart (the user's choice, 2026-12-15)
- The user tried the grid at 1 m, 0.5 m round the house, and 0.62 m over the whole lot (test-only branch `test-ddgi-whole`, `?ddgiwhole`, `?ddgispacing`, `?ddgimax`; never merged). Choice: half a metre round the house only. "The 0.5 m has more latency but is still in my budget."
- Shipped: the grid starts at 0.5 m (`START_SPACING`), and the cap is 16 384 probes (`MAX_PROBES`, was 4096). A bigger house grows the spacing in 1.25 steps as before: the 40-room house sits at about 0.61 m (13 320 probes). Atlases and the ray buffer are sized to the cap, so they take about 4x the GPU memory while Bounced light is On (the distance atlas about 85 MB, the ray buffer at most 64 MiB).
- Measured with Bounced light On (Playwright Chromium, this PC, against the live 1 m build): the user's house, steady frames median 10 ms against 5 ms (p95 15 against 5); the 40-room house, median 9.9 against 5.1 ms. Five Bounced-light switches on the 40-room house: 0 errors, one frame of 50-70 ms at each switch (live today: 45-55 ms, 2 of 5 runs over 50). 468 files, 5446 tests pass.
- Same day: the lit square round the house fixed (OBSTACLES "Bounced light's lit square"), and the hover crash on a mesh without a material (OBSTACLES).

## v35 traced glass (B7) reopened: the user's answers (2026-12-15)
- The user tried the v32 spike (`v32-glass`, `?rtglass=1`) with Bounced light On: "Sure is heavy but I won't complain for how it looks, looks great." That overturns v32's "not built"; it is planned as v35.
- Q1 both reflections and refraction are traced. Q2 only smooth glass is traced (pattern `none`); ribs, blocks, hammered and the glass-block unit keep today's look this round (their streaks need a half-resolution trace with temporal filtering, about 6 ms, a later round). Q3 hits are shaded with their real textures, so no hit is plainer than today. Q4 a "Traced glass" setting beside Bounced light, Off by default, WebGPU and New only, usable only while Bounced light is On. Q5 no frame over 100 ms when either setting is switched: one shared BVH built once, shaders compiled ahead. Q6 a Double or Triple reflects off its outer pane and is offset by its total glass thickness; spacers stay out of the rays. Q7 20 FPS with both On on the 40-room house and the Optical Glass House, on a quiet GPU. Q8 frosted glass keeps today's look.
- Round 2 (the user, 2026-12-15): Q9 if both settings together fall under 20 FPS, the traced glass goes to half resolution with temporal smoothing rather than the frame rate giving way. Q10 railing glass (balconies, stairs, voids) is traced like openings. Mine, in the plan: a traced ray meeting patterned or frosted glass passes through it with its tint, as today's look does; Traced glass goes off and greys out with Bounced light and comes back with it.

## v36 custom facade: the user's answers (2026-12-15)
- Asked what is next (UI clean-ups or something better); the advisor and the user chose the custom facade. UI clean-up becomes a later audit (`/design critique` on each card and popover, a ranked list).
- References the user gave (pictures kept out of the repo): a sawtooth facade of bricks turned about 45° and pushed out in offset rows; and a parametric brick wall where each brick sticks out by a different amount along a sweeping wave.
- Round 1 (all yes): Q0 facade before UI. Q1 a fifth facade kind "Custom": a cell (a width × height × depth box) filled with ordinary solid shapes, tiled over a wall face. Q2 "Edit cell" opens an isolated scene with the same shape tools, showing the cell's box and a sample wall face; Done updates every wall using it. Q3 fit modes Fixed size / Stretch to fit (default) / Count, plus offset and cell gap. Q4 cells touching an opening are dropped whole by default. Q5 the whole face; a drawn region later. Q6 cells live in the house file; a cell can also be saved to the browser's parts list. Q7 a triangle cap per wall side (about 20 000) in Bounced light; past it the light sees a plain slab, and the editor shows the count. Q8 not in the first version: glass in cells, curved walls, wrapping round corners; today's limits stay (runs past T-junctions, cut shapes do not cut it). Gradients were in Q8's list but Q12 brought them back. Q9 a throwaway prototype before the SPEC.
- Round 2 (all yes): Q10 "At openings: Skip cells (default) / Cut cells" (cut trims cells to a clear rectangle round each opening). Q11 a row offset as a fraction of a cell (0 default, ½ = running bond). Q12 Variation: push-out and/or turn between a min and a max, driven by a Wave (direction, length, height) or Along a curve drawn on the face (strongest near the curve, fading with distance); painting the strength comes later. Q13 brick-sized cells go past the light cap; the editor warns. Q14 with Gap 0 the cells sit on the face and the wall's finish shows between them; no hiding the wall. Q15 the prototype holds the cell editor, one wall with the sawtooth cell, and the Wave variation on a brick.
- Prototype built 2026-12-15 on local branch `v36-proto` (worktree `hb-v36-proto`, never merged): `?proto=facade`, served with the `hb-facade-proto` launch entry on 5204. Open for the user: in Fixed size the prototype clips the part cell at a wall's end, where Q3 said leftover stays empty. One box per brick on an 8 × 4 m wall is already about 30 000 triangles, over the guessed light cap; measure the cap in the SPEC round.
- Scope reopened by the user (2026-12-15): the brick walls were examples, not the scope. "Parametric facade" means the whole family (elements, layouts, drivers, materials, where on a building). Q1 (a fifth kind "Custom") and Q8 (the left-out list) are no longer settled; research first (RESEARCH-FACADE.md), then grilling round 3. The prototype stays as one point on that map.
- Round 3 (the user: "Yes to all", 2026-12-15), after RESEARCH-FACADE.md: Q16 first version families: patterned brick (rotated, projecting, hit-and-miss), fins/louvres, slats, terracotta rods, 3D tiles, glass blocks, perforated panels, mesh; later: folded, Voronoi, diagrid, kinetic, planted. Q17 one system: the isolated cell editor builds any element, each family a preset; Louvres, Screen and Boards become presets and old saves load as them, unchanged. Q18 layout: grid with a row offset and a column offset (running bond, hex-like stagger); radial and true hex later. Q19 variation is a stack of rules (property, driver, min–max range, easing curve); properties push-out, turn, tilt, size, leave out, colour shade; drivers constant, wave, point attractor, curve attractor, noise, height, distance to windows, uploaded greyscale image. Q20 no sun-exposure driver yet; the card hints from the wall's real orientation (site latitude and north). Q21 hosts: whole wall face or a band rectangle, a gap 0–1 m in front (default 0.3 m for screens and slats), and a freestanding screen drawn as a line; balcony infill and one-window-only later. Q22 new materials terracotta, corten, aluminium, timber slat, GRC, and glass in cells (today's glass look, not traced). Q23 perforated hole size from a driver or image, drawn as a texture. Q24 soft buildability warnings (turn beyond about ±20°, deep push-out), never blocking. Q25 Fixed size trims the end element (overrides Q3's "leftover empty"). Q26 cut elements are capped solid. Q27 measure Bounced light's cost per copy before the SPEC.
- Q27 measured (2026-12-15, Playwright Chromium, this PC, branch `v36-proto` hook `__facadeLoad(n)`: one instanced wall of n brick boxes, Bounced light On, New look; harness scratchpad `v36/load.mjs`, 0 errors). Bounced light stores the brick shape once; cost grows with copies. BVH rebuild main-thread block per added wall: 40-room house 74 ms at 2 500, 103 at 5 000, 161 at 10 000, 277 at 20 000, 528 at 40 000, 1 035 at 80 000 (the street house about 15% less). Steady frames unchanged up to 20 000 (40-room median 9.9 ms, p95 ≤ 15), p95 30 at 40 000, broken at 80 000 (median 55 ms). Follow-up (`v36/load2.mjs`): the hitch is paid by EVERY edit in the house, not only facade edits, because the whole BVH is rebuilt: with 10 000 copies present, one unrelated edit blocks 110 ms (street house, bricks on its front) to 150 ms (40-room); with 20 000, 216-271 ms; with none, 8-36 ms. Steady p95 against the n=0 baseline: street house 15.1 → 15.2 (10 000) → 20 (20 000); 40-room 10.1 → 10.1 → 15 (its bricks stood at the lot edge, so its frame numbers are provisional). 10 000 copies is about three or four 8 × 4 m brick walls. Open for the SPEC: a copy budget, or keeping facades in a BVH part that unrelated edits do not rebuild.
- BVH study (senior, `scratchpad\v36\bvh-split.md`): the cost was instances × BVH roots; a grouped BoxGeometry gives 6 roots per brick. Measured with the brick's groups cleared (`v36/load2.mjs`, `?nogroups`, 2026-12-15): an unrelated edit with 10 000 copies blocks 21 ms (street house; 110 before) and 52 ms (40-room; 150 before); with 20 000, 44 and 67 ms; steady p95 unchanged (15.1 / 10.1 ms). So no copy budget is needed below 20 000: SPEC v36 rule 9 takes the single-root build (`indirect: true` for single-material meshes), the change-detection fix and incremental surface refreshes. Cached blocks (b′) only if a house passes about 40 000 entries.

## v36 tracks A-D merged (2026-12-16, local main, not pushed)
- Phase A (data, save v22, split/heal travel, the placeCopies engine), then four parallel tracks: B1 drawing, B2 Bounced light, C card, D cell editor. Each was reviewed by a reviewer subagent; every blocker and should-fix went back to its worker and was fixed with tests (B1: a look change reset panel, mesh and glass copies; B2: repeats and roof beams forced a light rebuild on every commit; C: Esc while placing closed the card, an undo mid-drag came back; D: outlines stored self-crossing after rounding, selection followed the wrong part).
- Mine, at review: undo and redo inside the cell editor reach only the steps made since it opened (the house is hidden, so earlier steps must not change unseen). `toolKeys` gained an optional "first" handler (asked before the others; consuming the key ends it) so a placing gesture owns Esc. One cut cap `PATTERN_CUT_MAX = 2000` in core, and one wall face (`patternFaceOf`) for the card and the drawing; the card counts the copies as drawn (`drawnCopies`).
- Mine, after trying it: the Wave preset pushes 50 mm, not the 90 mm my brief gave, so a preset never raises its own "Hard to build" hint (rule 12 calls more than half the cell depth hard). This halves its relief; the user can push further and sees the hint.
- Verified by me on merged main: typecheck, lint, 510 files / 5963 tests, build. Browser (Playwright Chromium, WebGPU, New look, production build of main): the Wave pattern on the cottage draws, cut at windows and the door, on the ground and upper levels (an upper level's copies draw when that level is shown); card → Edit cell → add a wedge → Done writes the cell, 0 console errors. Bounced light with real pattern meshes (all 8 cast shadows and are traced): a commit that draws nothing gives 0 rebuilds; an unrelated wall edit blocks 14 ms at 2 960 copies and 38 ms at 10 586; a pattern edit gives exactly 1 rebuild, 17 / 25 ms; steady p95 5.1 ms at 0, 2 960 and 10 586 copies. Harness `scratchpad\v36\int\light.mjs`.
- Merged after: B1's second fix round (a held value lives until it has gone a whole 500 ms settle unused; the cut-piece cache is bounded at 48 MB, not by count; a copy's extent from the cell's points worked out once, 65 to 0.6 ms at 20 000 copies x 24 parts, 13-16 ms when every copy is turned; a manifold load that fails draws no cut copies and warns once). E1: drawn finishes for terracotta, corten, aluminium, timber and GRC (grey maps made in code, tinted by the part's colour, timber grain along a part's longest side; brick, concrete, painted and glass unchanged, by a fingerprint test). E2: the freestanding screen (below).
- drei `Line` under WebGPU, settled (2026-12-16): track C's "LineMaterial is not compatible" errors came from its own first draft calling drei's `Line` in the main canvas. The app's tools use `src/scene/lines/Line` (WebGPU draws it with `Line2NodeMaterial`); measured on the merged build, WebGPU New: a Measure line draws, 0 errors. The cell editor's drei `Line` and `Edges` run in the editor's own WebGL canvas, so they are fine. New code in the main canvas must use `scene/lines/Line`, never drei's. Also fixed: the card's face lines drew an empty set (one WebGPU "vertex count of 0" warning per page).

## v36 E2 the freestanding screen: mine, in the brief and at review (2026-12-16)
- A railing kind Screen: a line drawn with the railing tool, 2.4 m high by default (0.3 to 6 m), Slats when made or when a railing turns into one; turning away keeps its pattern. The line is unfolded into one face and laid out once, so rows, offsets and drivers run on round corners; each segment draws its stretch, a copy crossing a joint cut on both sides. Cells stand centred on the line. Copies select the screen, and each segment has an invisible pick box so an empty cell is still selectable. The pattern card takes a host (a wall side or a screen); for a screen it hides Gap, At openings, the compass hint and the Old presets.
- The worker's own call, kept: a screen's picker offers no "None" (a screen with no pattern would be an invisible box; to stop being a screen, pick another Kind).
- Review round (fixed): a click on one segment could place a face point on another segment's plane, above the top; cells pushed back stood outside the walker, pick and outer boxes (a screen now encloses pushes on both sides; walls unchanged); the cut cap and the card's cut count ran per segment (now over the whole line, PATTERN_CUT_MAX distinct copies); each segment laid out the whole line again (now once: 10 segments, 18 120 copies, 58.9 to 12.9 ms); a screen of no length is refused by the tool, a node drag and a kind switch.
- Known limit: a mirrored screen keeps its node order, so pushes and off-centre parts end up on the other side of the line (walls have the same limit).

## v36 verified whole (2026-12-16, merged main, production build, Playwright Chromium)
- typecheck, lint, 518 files / 6051 tests, build.
- The user's own house against the live build (origin/main 19b6fc0): the same mesh counts (139 New WebGPU, 138 Classic WebGL), 130 meshes in Bounced light, 0 errors in both; Classic WebGL pixel-identical (no pixel off by more than 40), New identical apart from its moving grain (24 of 1.26 M pixels off by more than 12 after a 3 px blur).
- A cottage with a Wave wall, an L-shaped Wave screen and a straight Slats screen: 4 131 copies, 3 pick boxes, Bounced light engaged with no error, 0 console errors in New WebGPU, Classic WebGPU and New WebGL.
- Bounced light with screens, measured on the final build (the cottage with the two screens): a commit that draws nothing gives 0 rebuilds, right after load and after every edit; an edit elsewhere blocks 11 ms; a wall pattern edit 1 rebuild (13 ms), a screen pattern edit 1 rebuild (9 ms); 0 errors. Steady p95 10 ms against 5.1 without the screens, twice over; fences standing in the same places cost the same (p95 10.1), because the probe grid grows with what stands on the lot (about 4 500 to 9 500 probes), so it is the grid, not the screens.
- The first Bounced-light build in a fresh browser blocks about 410 ms in roughly half the launches and about 16 ms in the rest, on the user's house: the live build (origin/main) too, 5 of 10 fresh launches, so not v36. Recorded in END-LIST.
- Driven by hand on the final build (the browser pane, New, WebGPU): Railing, Kind Screen, an L drawn, Slats at 2.4 m; a click on a slat selects it; Wave picked in the card; Edit cell, a wedge added, Done (2 parts); undo (1 part). A wall: Facade, Wave, "Faces E", Edit cell, a box added and set to Corten, Done (2 parts); undo twice (material, then the part). 0 console errors.
- A second review, on B1's second fix round and E2's fix round (neither had one): one should-fix, fixed (a value held late was taken back under its old key, so a stale material variant could be handed to new meshes; now it goes under a key of its own and the next mesh gets a fresh one); two nits left (a zero-length screen from a file saved by a pre-fix test build loads but cannot be clicked; no build that could write one was deployed; a fake timer left pending in one test file can stall the cache's settle in later tests of that file).
- Not measured: 20 000 real copies on one screen.

## v37 controls at the object: round 1, the user's answers (2026-12-16)
The user: "the UI is too crowded … we need something more like the arrow or nodes or wedge, the UI is reactive depends on the object". Research: `RESEARCH-CONTEXTUAL-UI.md`; the critique `audits/ui-critique.md`; the card-against-handle inventory `audits/handles-inventory.md`. Sketches of A/B/C over one selected window were shown (scratchpad `ui-audit\mock\option-*.png`). "Yes to all" on:
- **Q1** The Save cell crash fix pushed (07a6c37).
- **Q2 Sizes live on the object.** A size with a handle leaves the card. While the object is selected each handle shows its value beside it; drag it, or click the value and type (Enter keeps, Esc puts it back). Sizes with no handle stay in the card until round 2 decides their handles.
- **Q3 A bar at the object** (direction C of the research): a slim bar by the selection with the kind's name, turn, duplicate, delete, hide, lock, the kind's few choices as drop-downs, a finish swatch, and More, which opens a short card for the rest (glass, panes, tint, the facade). Not the slimmed side card (B), not a ring (D).
- **Q4 The bars too, this round:** the top bar and tool bar fit the window; the display switches (Clearances, Dimensions, Image, Sun & wind, Blur, Look, Sun, Grid) fold into one "View" button.
- **Q5 Widths unchanged:** laptop and desktop first, finger tablets from 768 px still work, no phone layout. Where the bar has no room to float (tablets) it sits along the bottom edge.
- **Q6 The feel:** The Sims 4 build mode (work on the thing, little else), with Revit's click-to-type dimensions and Archicad's small palette by the clicked part as working references.
- Next: round 2 (bar contents per kind, More, the facade panel, finish swatch against the Paint tool, new handles, tool cards, the View button), then a throwaway prototype on the window and the wall before any spec.

## v37 controls at the object: round 2, the user's answers (2026-12-16)
"Yes" to all eleven:
- **Q1 The bar's contents.** Every bar: the kind's name, six icons (turn left, turn right, duplicate, delete, hide, lock), at most two drop-downs, the finish swatches, More. Size presets join the value you click to type (a wall's thickness offers 10/15/20/30 cm). Per kind: wall Facade ▾ and Up to roof (only under a roof), swatches Side A/B, More: Stands at, lower band, Edit pattern, Make smooth; door/window Type ▾ (presets and fill in one list) and Shape ▾, swatch Frame (+ Door), More: glass, Opens, Depth, arch rise, Corner window; roof Style ▾, Slopes/Ends, More: ceiling and beams, mansard, dormers, high side, railing on free edges; floor Top/Sides, More: railing on free edges; void Railing ▾ and swatch; stair Shape ▾, More: turn, landing, going, railing, handrail; column Section ▾; railing Kind ▾ (screen: Pattern ▾), More: glass, the screen's pattern; room its name typed on the bar, Floor/Ceiling; furniture one swatch; shape Makes ▾, More: Lift, Detach; 2+ selected: Mirror ←→, Mirror ↑↓, Join/Break apart as icons. Every More also holds Repeat, Save as part, Add to selection.
- **Q2 The More card** opens where today's card sits, hugs its content, sections fold showing their values; open while the same object stays selected, closed by deselecting or Esc.
- **Q3 The facade panel:** More → Edit pattern opens a wider panel on the right (pattern and rules, one section open at a time); the screen railing uses it too; the cell editor unchanged.
- **Q4 Finishes:** a swatch opens the finish picker at the swatch; the Paint tool stays the brush.
- **Q5 New handles:** railing height; stair climb (at the top step); roof height above the walls (`baseArrow`, unused today); Stands at on walls and columns; furniture width, depth, height; pitch on shed, hip and butterfly. Stair going and landing stay in More.
- **Q6 Labels never pile up:** each handle's value beside it; where two would overlap, the farther hides until its handle is hovered.
- **Q7 The bar's place:** just above the selection on screen, below when there is no room; never over a handle; above the tool bar when the selection fills the view or the window is under 1024 px.
- **Q8 Tool cards** (a drawing tool, nothing selected) stay on the left, slimmed the same way.
- **Q9 The top bar:** Edit, Undo, Redo · Orbit, Plan, Elevation, Walk · Cutaway · Display ▾ (Show: Clearances, Dimensions, Image, Sun & wind, Grid; Look and sun; Blur) · View mode, Parts, Hidden · Projects ▾ (with Export, Import, Clear the lot). "Display", because "View" is view mode (V).
- **Q10 The tool bar:** labels from 1440 px; narrower, icons with key numbers and the name on hover; cards stop above it.
- **Q11 Motion:** the motion audit's plans 001 (press), 002 (bar and More grow in from the object, 150 ms), 004 (3D respects reduced motion), 005 (toasts), and 003 (Elevation side turns swing about 250 ms instead of cutting).
- Next: a throwaway prototype of the bar on the window and the wall for the user to try, before any spec.

## Glass lens: patterned glass bends by distance (the user's yes, 2026-12-17)
- The user, of the Optical Glass House screen in New: "again the refraction its not what i expect". Their reference (2026-12-07, the real house at night): every 235 x 50 mm block shows its own small piece of the garden.
- Measured (OBSTACLES "Patterned glass barely bends what is behind it"): three's transmission samples the background where the refracted ray leaves after `thickness` metres (0.08 for blocks), so the view behind the screen did not move. A fixed 1 m already breaks it into block cells, close to the photo; 3 m scrambles it. The right distance is the distance to what is behind, which changes per pixel.
- Proposed and accepted ("Yes"): in New, patterned glass bends by direction, the shift growing with the distance to what is behind (read from the depth buffer); each block's face acts as a soft lens so each block shows its own small piece of the scene; ribs and hammered get the same rule; senior designs it. Not in it: traced patterned glass, caustics, Classic, glass or water seen through patterned glass.
- Found before designing: WebGPU's viewport depth holds the opaque scene behind the glass, through the effects pass and with Bounced light On (tested by drawing it as the screen's colour on 5206). WebGL's transmission target is multisampled with no readable depth (three r187 `renderTransmissionPass`), so WebGL bends by a fixed distance instead: the user was promised both renderers, and is told WebGL's is the approximate one.
- Built (2026-12-17), decided along the way and told to the user:
  - Per-block tilt 0.05, the user's choice (2026-12-17, over 0.08): 0.03 left the trees' outlines whole from the street; 0.05 and 0.08 both break them, and in the same light look alike from 7 m and at the stair from 1.5 m. (First recorded as "0.08 turns the stair into a dark jumble": that picture had Bounced light's darker room, the others did not.)
  - A glass unit's thickness no longer moves the view through patterned glass (the distance behind does); it still deepens the tint, as before.
  - Square block glass without `glass.block` (v21 saves) gets the per-block lens too, on its square grid (lens.ts `lensBlockOf`), so old block glass looks like new.
  - WebGL can pull something close in front of the glass into it at its outline (a box 3 m in front: slivers about 25 px wide at 800 px); WebGPU tests the depth and does not.

## Facade round 4: the architect friend's first feedback (the user, 2026-12-18)

- The friend's first feedback, through the user: "it needs the complex parametric facade". v36 (parametric facades) had been on the live demo since 2026-12-16; whether he had tried it was not known.
- The user's answers ("Yes to all"): Q1 the friend tries v36 on the live demo, makes one facade he has in mind and notes where he gets stuck; that list decides the facade version after next. Q2 he names one or two real buildings or pictures, and what he tried to make. Q3 the next facade version is pattern facades on curved walls and wrapping round a corner (v36 draws none on curved walls and its card says "Straight walls only"); the rest of "Not in v36" waits for his pictures.
- My reason for Q3 was too strong: I wrote "your house is curved". The user's screenshot shows a curved balcony and its railing; the user's house file in the repo (an old copy, 2026-12-08, save v6) has 1 curved wall of 48, 1 curved roof, no curved floor. Checked after (2026-12-18): a pattern screen along a curve has the railing fault too: laid out per 10 cm piece, a 2.4 m screen on a 1.5 m straight plus a quarter circle of 2 m radius cuts most copies at the joints (Wave 496 of 688, Glass blocks 192 of 276, Terracotta rods 60 of 60; on a straight line of the same length 32, 0, 0), and a face cuts at most PATTERN_CUT_MAX = 2000. And a curved wall's older kinds measure along its centre line (`facePoint`), so their spacing grows on the outside face and shrinks on the inside.
- Round 5 (the user: "Yes to all", 2026-12-18): Q4 curved walls and screens along a curve in one version, sharing the railing fix's rule (laid out along the whole curve; a bend over 10° is a joint). Q5 cells stay flat, each turned to face out at its centre; bent cells later if the friend's pictures need them. Q6 each face is laid out along its own length (outside and inside of a curve differ); the older kinds keep measuring the centre line, so old saves look the same. Q7 wrapping round a corner is one pattern laid out across walls joined end to end (rows, offsets and drivers continue; a copy crossing the corner is cut on both sides), stored as a link between the walls: a new save version, old saves load unchanged. Q8 built now in today's pattern card; the v37 bar moves it into its facade panel later. Q9 no prototype: judged on the build, on a test house with a curved wall, an L corner and a curved screen.
- Round 6 (the user: "Yes to all", 2026-12-18): Q10 flat cells may open wedge gaps on the outside of a curve and meet on the inside or at an inside corner; where neighbours overlap the card shows a soft "Hard to build" hint, never blocking. Q11 a layer is laid out along the line its cells stand on (the face plus its gap; a screen's own line), so a cell keeps its size where it stands; straight walls come out the same. Q12 a wrap follows the same face (outside to outside) through every joint where exactly two walls meet end to end (square, angled, curved), and stops at a T junction, a free end or a wall standing at another base; walls of different heights share it, each drawing up to its own top; a closed ring wraps all round. Q13 a "Wrap round corners" switch in the pattern card, off by default; turning it on puts the pattern on every face of the chain, replacing theirs, one undo step; editing it on any wall edits all. Q14 when a wall of a wrap is deleted, split, moved off its joint or meets a new T, the wrap re-forms from what is still joined, and a wall cut off keeps its own copy, unwrapped. Q15 built here by me, phase by phase, tests first, a reviewer agent on each phase; no outside agents.

## Railings on curves (the user's report, 2026-12-18)

- The user saw a curved balcony railing whose bars turned thick and crowded where it bends. Cause: every straight piece was laid out on its own, and a curve is stored as pieces of at most 10 cm, so each piece got a 5 cm post at both ends and no bars (a straight 1.5 m into a quarter circle of 2 m radius: 35 posts and 8 bars instead of 6 and 25). Glass on a curve showed no glass at all, and a picket fence became a solid wall of posts.
- Fixed by laying a railing out along its whole line between corners (a turn over 10°; a curve's pieces turn 3° at most): SPEC v15 rule 7. The 10° is mine, not the user's. Square corners draw as before: the ten railings of the reference houses and the 40-room house draw identically (the review's check against the old code).
- Review (2026-12-18), changes it confirmed, kept: a straight edge with an extra node on it (a floor drawn with one, then "Railing on free edges") or a bend of 10° or less loses the post at that node and is spaced again along the edge; the old layout's glass panel of negative length on a piece shorter than a post is gone. Cost it found: a curved railing draws as more instanced meshes, because boxes cut at a bay's end get lengths of their own (a balcony arc up to 10 against 3; a 240 m fence winding on 0.5 m curves about 65 against 1). Its other finding, slow layout on long tight curves (145 ms at 960 m), is fixed: the pieces are found by binary search, and a 240 m winding fence lays out in under 7 ms for every kind (budget test, 50 ms).

## Tool bar without key numbers (the user, 2026-12-18)

- The small key numbers (1-9, 0, N, F, O, M) are no longer drawn on the tool buttons, so the bar reads cleaner. The keys still work; a button's tooltip still names its key ("Wall (2)"), and `aria-keyshortcuts` still carries it.

## v38 Part A as built: screens along a curve (2026-12-18)

- Built on branch `v38` (worktree `../hb-v38`, port 5212) per SPEC v38 rules 1, 2, 5–7. A screen's line is drawn in stretches cut only at bends over 10°; on a bent stretch each copy stands flat on the polyline under its centre (`faceBend.ts` `polylineBend`); a cut copy reaching past a stretch's end is placed by the line at that end, so the halves meet; ray boxes are broken at the line's nodes and overlap enough to close the wedge between flat pieces.
- Measured on the balcony line (1.5 m straight + quarter circle r 2 m, 2.4 m high), headless, glass-box house: meshes per screen Wave 34 → 2, Glass blocks 34 → 1, Terracotta rods 33 → 1; cut copies Wave 496 → 32, Glass blocks 192 → 0, rods 60 → 0 (the straight line's numbers); frame time unchanged (vsync-bound headless, median 5 ms both). Sheet: scratchpad `v38\screens-curve-sheet.png`.
- The trade-off of Q5 (flat cells), seen: a cell as wide as Terracotta rods (1.5 m) on a 2 m radius becomes a straight chord, with small notches between neighbours; v36 bent it by cutting it every 10 cm. Bent cells stay "later, if the friend's pictures need them".
- Unchanged, pinned: a golden of v36's drawing (266 straight wall faces with 7 layers on three reference houses, 16 square-cornered screens, the older kinds on curved walls), taken at 8b3133e; after the review its digest sees one copy moved by 0.1 mm or two copies swapping turns.
- Review (reviewer agent): no added bug in practice. Found and fixed: the first golden's sums could miss one moved or swapped copy; SPEC rule 6's wording now matches the code (each segment keeps its direction except within half a segment of a node). Kept as known limits: a cut copy reaching past both ends of a stretch shorter than the cell is placed by its centre (a few millimetres off its neighbours, contrived shapes only); on the inside of a kink a padded ray box pokes out about 2 mm. Performance: 100 m of half circles r 0.5 m (3 841 nodes) lays out and places in 5–15 ms; a raycast over its 3 840 boxes takes under 1 ms.
- The "Hard to build" hint for cells meeting on the inside of a curve (rule 3) comes with Part B, for screens and curved walls together.

## v38 Part B as built: pattern facades on curved walls (2026-12-18)

- Built on branch `v38-b` (worktree `../hb-v38b`, port 5213) per SPEC v38 rules 3, 8–10. A curved wall side's face is laid out along its line (the face moved out by the layer's gap; length |sweep| · R_line, openings scaled by R_line / R_centre) and each copy stands flat on it (`wallBend.ts`); the card, walker, picking and handles all measure the same face. A concave face tighter than 1 cm of radius carries nothing and its card says "This face curves too tightly to carry a pattern".
- Measured headless on three 5 m chords bowing 1.6 m (radius 2.75 m) with a door, the same preset on both faces: drawn instances equal the engine's count on all six faces (Wave 882 / 946 whole and one cut mesh each side; Glass blocks 384 / 414; Terracotta rods 64 / 89); frame time unchanged (median 5 ms). Sheet: scratchpad `v38b\walls-curve-sheet.png`.
- In the browser pane: the card on a curved wall counts, edits and shows the band; its handles stand on the curved face and drag (one undo step); Wave on a concave face shows "Hard to build: cells meet on the inside of the curve"; Terracotta rods there (6 cm deep) rightly do not.
- As on screens (Part A), wide flat cells become chords: a Terracotta rod (1.5 m) on the convex face's 3.13 m line touches it at its middle and stands 9 cm off it at its ends.
- The hint measures the parts drawn, not the cell's box (the advisor caught the box: it flagged Fins, whose 5 cm fins stand 25 cm apart, on every inside curve). Each part's box corners in plan, at the largest size the rules allow, span an angle about the curve's centre; neighbours a pitch apart meet when the span is wider, by more than 1 mm beyond any overlap they already have on a straight line. Swept over every preset on a 2.4 m inside face and the balcony screen: Fins, Slats, Glass blocks, Stack, Hit-and-miss, Perforated, Mesh say nothing; Sawtooth tiles and Diamond tiles (parts touching, or 3 mm apart, edge to edge) and Wave (pushed) say "Hard to build". A wide flat cell on a very tight inside curve spreads at its front instead (Terracotta rods: the hint shows at a 4.8 m radius, not at 2.1 m), which is the geometry. Rule turn and tilt are not counted.
- Review (reviewer agent) found one real bug, fixed: every cell on a curved wall's left face was drawn inside out (100% of its triangles culled the wrong way, both bulge signs). A straight left face's mirror sits in its group frame, which three sees and turns faces round for; the bend had moved the mirror into each copy's own matrix, which three never sees. The mirror now stays in the group frame (`wallBendFrame`). A test counts every drawn triangle's facing against how three culls it, on walls (straight, both curves, both sides, whole and cut) and on screens (straight and the balcony curve: Part A's screens were right). My first browser sheet showed the hollow-looking bricks on the inside face and I missed them; the sheet now sets before and after side by side.
- Also from the review: the hint takes a face on the inside of the curve by the curve's side, not by its radius (a face standing on the centre line was missed); it reaches the cells' depth at their largest size and holds rule sums within the engine's limits; a screen's bend counts as tight as the drawing turns it (over the shorter segment, not the mean); a face too tight to carry a pattern says only that. Flat pieces for picking and handles are also cut at 10° of turn, so a very tight line still bends. `patternFaceOf` now needs its side and gap.
- Performance: a Wave on a 35 m arc lays out 6 300 copies a face in 10 ms; both faces (12 520 cells) mount in 47 ms (tests' DOM).
- Kept as known: on an inside face a flat cell tangent at its middle sinks its ends (w/2)² / 2R toward the wall (2.6 mm for 22.5 cm bricks at 2.4 m), inside the gap when there is one; on a convex face the walker's boxes stop at the layer's depth on the radius, so a wide flat cell's front corners reach up to about (w/2)² / 2R past them (1.8 cm for 40 cm cells on 1 m).
