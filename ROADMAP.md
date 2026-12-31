# Roadmap

Agreed 2026-12-08. Order: **A. Mechanics** (next), then **B. Visuals**, then
**C. Presenting the work**. Every step starts with a grilling round; one step is
not one version, a grilling round decides how much goes into each version.

The aim: let the user and an architect friend put any house idea into form without
the tool getting in the way. Mechanics come first because every visual step depends
on what the house is made of. While grilling mechanics, keep room for later visuals:
a material slot per wall face, roof and slab in the save file; textures measured in
metres; facades as their own building part.

# A. Mechanics (next)

Gaps found 2026-12-08 from `SPEC.md`, its out-of-scope list and the code, ordered
by how much each blocks free design. A grilling round may reorder them.

## How we check (applies to every step, starts before A1)

The roof clipping and the roof that wasn't flush (v7) passed tests and single-view
checks and were found by the user. So:

- **Reference houses:** the user's current house, a glass box, a pitched cottage, a
  split-level. Each has fixed camera angles (outside from four sides, inside, top down).
  Every version renders them before merging and the pictures are compared with the
  previous version's.
- **Watching a real user:** the architect friend builds one real project and notes each
  time they get stuck or reach for something that isn't there. Their list reorders
  this roadmap. First feedback (via the user, 2026-12-18): "it needs the complex parametric
  facade". Next facade step: pattern facades on curved walls and wrapping round a corner; the friend
  tries v36 on the live demo and sends where he got stuck, with one or two reference
  buildings (DECISIONS "Facade round 4").

## Versions (decided 2026-12-08)

- **v8** (SPEC "## v8"): reference houses; multi-select, glow outlines, gizmo (move,
  rotate, mirror), copy/paste/duplicate via the system clipboard, add a point, the
  brush for every part.
- **v8.1** (user feedback 2026-12-08, polish): blur strength slider, blur off by default;
  Add level always empty (no "copy walls from below"); grid show/hide; smoother curves;
  a settable slab edge finish per level (proof of concept; the user expects it per wall
  later); a view mode with no grid and every level shown, still sliced between levels
  and with the roof hideable (grilled 2026-12-08, Q1–Q6, Q9–Q11 yes); built and merged 2026-12-08, main f0d4b9c, not pushed).
- **Postponed from v8.1:** painting ceilings (the camera never sees them; a "Ceilings"
  switch on the brush was proposed, or wait for walking inside, A3); the faint line where
  two walls meet in a T (seen inside the cottage where the partition meets the back wall;
  not the shadow bias, tested; the user will send screenshots).
- **v9** also takes from the same feedback (moved to the connected house, grill 2026-12-09): balcony floor and ground floor flush with walls (user's screenshot 2026-12-09: a drawn ground floor does not meet the wall face), slab flush
  (less visible), curved roof meeting a straight roof flush (0.5 off today at overhang 0),
  a settable grid size (walls snap to 1 m, shapes to 0.5 m today), and window depth in
  the wall (inset look) once wall thickness is settable (A2).
- **Later** from the same feedback: a knife that cuts a freely drawn node shape into a wall
  and pushes it in or out, making new faces to colour (design with A4); curved floors
  (A12, joins v9 if there is room).
- **v9 = build mode and edit mode** (grilled 2026-12-09, Q1–Q16 yes; built and merged 2026-12-09, main db0357f, not pushed; rules in SPEC v9):
  build mode is quiet: a selection shows a thin edge and a few white handles, one job each
  (handle shapes are ours). Roof: a side arrow per edge (moves that edge parallel, the
  neighbours stretch), a top arrow (gable pitch, both slopes together; flat thickness; cone
  pitch), a wedge per eave (that edge's overhang). No base-height arrow (the card keeps the
  number until the connected house sets it). No rotation ring and no floating panel: every
  card starts with a row Rotate left, Rotate right (90°), Duplicate, Delete; R / Shift+R
  rotate; dragging the object moves it. Edit mode (its own switch) holds the precise layer:
  corner points, edge bending, add a point, the free-rotation gizmo; later free shapes, cut,
  knife, push in or out (A4). A curved roof *surface* is later.
- **v10 = free shapes, cut, knife, push in/out** (grilled 2026-12-09, Q1–Q24 yes; built and merged 2026-12-09, main c99123f, not pushed; rules in SPEC v10). Not in v10: cutting slabs and roofs, join/union, knife on curved walls, curved knife edges. v10 pushed 2026-12-10.
- **v11 = object snapping and the connected house** (grilled 2026-12-10, Q1–Q16 yes; built and merged 2026-12-10, main c742634, not pushed; rules in SPEC v11). Snap to wall ends, midpoints, faces, guides and corners (Ctrl or the grid popover switch turns it off); terraces and balconies meet the wall faces with no lip; smooth curve bends and "Make smooth"; stairs fit between walls; columns flush to faces. Built by three Haiku Code Mode CLI workers.
- **Back to the drawing board (2026-12-10, with the advisor).** The plan below replaces the
  old v12–v14 lines (wall thickness, then typed sizes, then railings). The user's goal: a
  design tool with game-like ease, focused on building houses (no characters, no money:
  the open question below is closed). The user wants to build any good architectural house,
  the Optical Glass House included. Looks (B) stay later. The friend has not yet built a
  project or written a stuck-list; when it comes, it reorders this. Evidence from the
  user's house: 23 posts of 10 cm placed one by one in three rows 0.5 m apart (a screen
  built by hand); two storeys with a void and no stair (a straight stair for 3 m runs
  4.5 m; the user confirmed stairs are a blocker); four flat roofs; nearly every report
  so far is about parts not meeting cleanly. Five abilities, ranked:
  1. **Make once, reuse**: repeat a part in a row or grid; save a group as your own part
     (screens, fences, louvres, furniture, the glass-block facade). Evidence: the posts.
  2. **Parts that always meet**: wall thickness per wall, window depth in the wall, gable
     walls cut by the roof above them. Evidence: the user's reports.
  3. **Height freedom**: anything at any height (split levels, sunken floors, walls on
     platforms, stairs of any shape). Inferred from the data model; stairs confirmed.
  4. **Standing inside**: walking at eye height (A3). Roadmap only.
  5. **Cut everywhere**: slabs, roofs, curved walls; join shapes. The v10 leftovers.
- **Next batch** (to grill): repeat and saved parts; stairs (L, U and more, landings);
  wall thickness and window inset. Phase A first, by the orchestrator: a per-wall
  thickness reader that still returns 0.15 everywhere (no change in behaviour) and a
  reference house with a stair, so the three tracks don't collide.
- **v12 built (2026-12-11, pushed 2026-12-11):** repeat (rows, grids, live, columns
  and shapes instanced) and saved parts; straight, L, U and spiral stairs with their own
  hole and railing; wall thickness per wall with Draw on Centre/Left/Right and window depth.
  Open: thinning a wall drawn Left or Right can move its outside face (the line must stay
  inside the body); a stair's hole is not checked against walls on the level above.
- **v13 built (2026-12-11, pushed 2026-12-11):** height freedom. Levels start at any height
  ("Starts at", list sorted by base); walls, columns and stairs stand on platforms and ride
  with them ("Stands at", repeat Up); floors sink into the ground down to 1.2 m; a stair can
  climb any height and lands on a platform; a stair's hole is checked against walls upstairs;
  the thickness arrow points out. Save v9. Open: a new level always stacks on top, so a
  half-level cannot go between two existing levels; a one-pixel grass seam shows at a pit's
  rim; rotating or mirroring a platform leaves what stands on it; Break apart of a repeat
  going straight up is refused; railings on raised edges.
- **v14 built (2026-12-12, pushed 2026-12-12):** camera modes and more build items. Orbit and Plan
  (flat drawing cut at 1.2 m, T) edit; Elevation (flat sides with level lines, ← →) and Walk
  (eye height, collision, stairs, falls; floor-height glass is a sliding door) only look.
  Typed sizes while drawing; Measure (M); Hide and Lock (H, L, a "Hidden" list; save v10);
  cut shapes cut slabs, ceilings and roofs (skylights); "Add level above" puts a level
  between two; rotate and mirror carry a platform's riders; the pit rim has no grass seam;
  a stair cannot climb through the floor above. Open: railings as objects; glass in holes;
  Break apart of a straight-up wall repeat stays refused (copies would sit inside the
  member); the pointer-lock and touch walking were not tried on real hardware.
- **v15 built (2026-12-12, grilled with the advisor for the user):** railings as placed objects
  (bars, glass, solid parapets; tool N; "Railing on free edges" where the drop is over 0.6 m),
  stair handrails (straight, L, U, spiral), hip roofs on any straight outline (straight skeleton),
  shed and butterfly roofs, walls "Up to roof" with openings in the raised part. Save v11.
- **v16 built (2026-12-13, grilled with the advisor for the user):** arched and round openings (glass,
  doors, holes), doors and bare holes bent on curved walls, corner windows (derived from two openings
  meeting at a corner; a "Corner" button), a facade layer per wall face (vertical and horizontal
  louvres, screens, boards), joining solid shapes into one union. Save v12.
- **v17 (2026-12-13):** inside the rooms: Ceiling Open / Flat under pitched roofs, exposed beams (gable, shed,
  butterfly), low walls (0.3 m up to the level height; the taller wall stays whole above), Niche and Shelf presets;
  mansard roofs (two slopes with a break); gable and shed dormers that shrink to fit where placed. Save v13.
- **v18 built (2026-12-13):** furniture and fixtures (30 kinds at real sizes, wall and corner snapping, clearance zones with a Clearances switch, walker blocked by furniture), save v14.
- **v20 done (2026-12-13):** parapets stand on the slab's edge, find free edges on walls up to 0.3 m thick, and follow their roof; scale measured on a 40-room house, all inside budget, so no code; touch for tablets (tap tolerance, double-size handles, Done/Back/Cancel/Turn buttons, Add and Pick toggles, one finger turns Orbit, a second finger cancels, tap a point then Delete).
- **Next:** B visuals, then C presenting, then D the neighbourhood challenge (grill the advisor first); after all of them, the Optical Glass House reference build.

## Steps

1. **Editing tools.** Box select and Shift-click to select several objects; copy, paste
   and duplicate (today the only Ctrl shortcuts are undo and redo); move, rotate,
   scale and mirror a group with a gizmo (Blender or Roblox Studio style); typed
   sizes while drawing ("4.2 m"); a measure tool; add a point to a wall or roof edge;
   snapping to other objects (midpoints, alignment lines, extending a line); hide and
   lock things to reach what's behind them.
2. **Limits.** Open question from the user: take all limits out? Recommendation, to
   settle in grilling: remove the arbitrary ones (lot size, fixed wall thickness,
   value ranges such as stair width, platform height, overhang, pitch); keep the rules
   that keep the house consistent (an opening stays inside its wall, a stair reaches
   the floor above), and turn refusals into warnings wherever the house stays valid.
   Known fixed limits: lot 24 × 24 m and flat; every wall 15 cm thick and centred on its
   line (want thickness per wall, drawing by the inside or outside face); stairs only
   straight, 4 directions, 0.9–1.2 m wide (want L, U and spiral stairs, landings, ramps);
   platforms only go up (0–1.2 m), never down.
3. **Walking inside.** A first-person mode at eye height (about 1.6 m), walking through
   doors and up stairs. Today the camera has a minimum distance and a tilt limit and
   can't get inside a room. Architects judge a space by standing in it.
4. **Free-form objects and cutting.** An object tool like Blender or Roblox Studio:
   add a shape (box, cylinder, sphere, wedge, cone, and more), then move, scale and
   rotate it with the A1 gizmo. Any shape can be set to **cut**: where it overlaps an
   object, it carves that shape out (Roblox's "Negate"). Shapes can be **joined** into one
   object (Roblox's "Union"). The cut should work on house parts too (an arched or round
   opening, a curved niche, a slot in a roof), so this may replace parts of A9.
   Decisions for grilling:
   - non-destructive (cuts stored and recomputed whenever the wall or shape changes,
     like Blender's Boolean modifier), not baked into the mesh;
   - which parts can be cut (walls, slabs, roofs, floors, free objects);
   - how a cut wall still counts as a wall for rooms, slabs and roofs;
   - the boolean library: **manifold-3d** (spike 2026-12-09, `csg-spike/REPORT.md`,
     re-run by the orchestrator): a curved-wall window cut p95 3.1–4.9 ms, always
     watertight, bad input throws a catchable `ManifoldError`, objects must be `delete()`d.
     `three-bvh-csg` was never manifold and a second cut opened a 2.3 cm gap. Ten windows
     at once took 24–69 ms, so cache the wall operand or cut in a worker.
5. **Safety parts.** Railings exist only around voids. Missing: stair handrails,
   balcony and terrace edge railings, parapets on flat roofs.
6. **Roof freedom.** Hip, shed (single-slope), butterfly and mansard roofs; skylights and
   dormers; gable end walls that follow the roof's slope (roofs linked to their walls);
   a different pitch per part of a cone.
7. **Section and level play.** Split levels and half levels; walls on platforms and
   steps onto platforms (deferred since v5); sunken floors; check how far a
   cantilevered upper floor works with today's balcony slabs.
8. **Inside the rooms.** Sloped and vaulted ceilings under pitched roofs, exposed
   beams, half-height walls, niches, built-in shelving.
9. **Openings and facade.** Corner windows that wrap a corner, arched openings, curved
   doors and curved bare holes; screens, louvres and cladding as their own layer
   (the glass-block wall in B2 needs this). Parametric facades built 2026-12-16 as v36 (SPEC v36): a
   repeated cell on a wall face or a freestanding screen, with an isolated cell editor and variation rules.
10. **Furniture and fixtures.** Beds, kitchen runs, bathroom fittings and more, at real
    sizes, to tell whether a room works.
11. **Site.** Terrain and slopes, paths, fences, pools, planting.
12. **Drawing leftovers.** Curved edges on drawn floors, Bézier walls, rotated rectangles
    from the Room tool.
13. **Known nits.** A flat roof's edge pattern stretches on diagonal edges; wood grain runs
    round on round columns; patterns stretch about 3% on curved walls.
14. **Scale.** Performance on a big house (no one has measured a 40-room house; matters
    once the lot can grow); tablet and touch input.

**Settled 2026-12-10:** a design tool with game-like ease, focused on houses; no
characters, no money.

# B. Visuals (after A)

## Goal

Real-time raytraced light while editing, in the browser (WebGL or WebGPU), holding a
stable 20 FPS in the first version. Not a game engine: all rules stay in TypeScript.

Why: glass and brick facades that look real. Reference picture: a glass-block facade
(Optical Glass House, Hiroshima) where each block shows a warped piece of the garden
behind it.

## What needs raytracing and what does not

| Effect | Without raytracing | Needs raytracing |
|---|---|---|
| Sky and street reflections in glass | yes (environment map) | only for exact reflections of the house itself |
| See-through, tinted, fluted, frosted, block glass | yes (`MeshPhysicalMaterial` transmission + normal map) | no |
| Sharp, soft and contact shadows | mostly | for best quality |
| Brick colour bleeding onto nearby surfaces (indirect light) | faked only | **yes** |
| Sunlight through glass into rooms | faked only | **yes** |
| Light patterns through glass (caustics) | faked (light cookie) | yes, and the most expensive |
| Subsurface scattering | faked (translucency) | rarely worth it here |

Brick bounces light, it does not refract it; subsurface scattering matters for marble,
wax and curtains, not facades.

## Steps

1. **Materials and sky.** (photo textures shipped 2026-12-14 as v31: brick, oak and shingle, New look, opt-in "Photo textures"; no HDRI and no parallax, see DECISIONS "v31 photo textures"; parallax (POM) measured 2026-12-14 as the v33 spike, not built: plainly better only right next to the camera, worse on oak, see DECISIONS "v33 result"; local branch `v33-pom`, `?pom=1`) Poly Haven textures (CC0, 1k–2k JPG, GL normals),
   texture sizes in world metres, so they don't stretch as walls resize (or
   triplanar mapping, which needs no UVs: decide in grilling). Normal maps everywhere,
   parallax (POM) on brick, stone and tiles. Poly Haven sky image (HDRI) plus tone mapping.
2. **Facades.** A glass curtain wall (frames, panels, tint), brick and other cladding.
   Glass types (clear, tinted, frosted, fluted, reeded, block, patterned), with
   patterns generated in code as normal maps; settings like rib width and block size.
   One panel per wall, never one mesh per block. Limits: one glass layer seen correctly,
   nothing outside the screen shows through the glass.
3. **Sun and light.** Sun position or time of day, soft shadows, interior lights.
   An FPS meter and a fixed test house, to measure 20 FPS from here on.
4. **Move to WebGPU.** (ported 2026-12-14 behind ?renderer=webgpu; same look as WebGL measured on five houses on a coarse grid, daytime; the default since 2026-12-14, the user's call, ?renderer=webgl for WebGL: WEBGPU-TRIAL.md) Switch three.js's renderer from WebGL to WebGPU, same look as
   before, FPS checked against step 3. Check whether three's WebGPU renderer and R3F
   are mature enough first.
5. **Research round** (done 2026-12-13, with gaps: RESEARCH-B5.md; picks in DECISIONS) (`research` skill), before any raytracing code. Read the original
   sources; write a note with each method's cost per frame, what it needs and how it
   fails. Then pick one indirect-light method and one caustics method.
   - Indirect light: DDGI (probe-based GI; Majercik et al. 2019, first candidate),
     SVGF denoising (Schied et al. 2017), ReSTIR GI (Ouyang et al. 2021), Lumen
     (Epic, SIGGRAPH 2022) and radiance cascades (Sannikov 2023) as reading.
   - Caustics: caustic mapping (Wyman, mid-2000s), photon mapping (Jensen) as the
     slow reference, and a precomputed light cookie per glass type and sun angle as
     the cheap option.
   - Code: `three-mesh-bvh` (ray-tracing structure, BVH), `three-gpu-pathtracer` as
     the reference image to check our fast frames against.
   - Names and dates are from memory; the research round confirms them.
6. **Raytracing test, then shadows and indirect light.** (measured 2026-12-13: BVH update 0.12 s after an edit, 47M rays/s. Indirect light shipped 2026-12-14 as v29: ray-traced DDGI probes on WebGPU behind "Bounced light", default Off; see SPEC "v29" and DECISIONS "v29 ship decisions") Compute-shader rays,
   about one per pixel, frames blended over time, a denoiser, BVH rebuilt on each edit
   (a house is a few thousand triangles, so the rebuild should take milliseconds).
   Built first as a throwaway test on a real house on the user's machine. **Stop
   and decide here** if it can't hold 20 FPS.
7. **Raytraced glass.** (built 2026-12-15 as v35 "Traced glass", SPEC v35. Reopened that day: the user tried the spike and wants it, see DECISIONS "v35 traced glass". Before:) (measured 2026-12-14 as the v32 spike, not built: the street view through the glass-block screen was not plainly better, see DECISIONS "v32 raytraced glass"; the spike stays on local branch `v32-glass`, `?rtglass=1`) Accurate reflections and see-through glass, better denoising.
7a. **Glass thickness** (asked by the user, 2026-12-14; shipped 2026-12-14 as v34, see SPEC "v34"). Today every pane is a fixed 1 cm
   box (`GLASS_THICKNESS` in `openingModel.ts`), whatever the glass. Wanted: a thickness per
   window or glass item, with presets (single, double and triple glazing with their gaps,
   laminated, glass block about 8-10 cm), so a pane reads thick at its edge and in section.
   Refraction through the thickness ties in with step 7. A save-format field, so old saves
   load at today's 1 cm; grill the details first.
8. **Later, maybe.** Caustics (measured 2026-12-14, not built: not visible at default glass sizes with the real sun; larger ribs or floor near the pane probably would be, see DECISIONS "v30 caustics"), subsurface scattering, a photo mode with full
   path tracing for still images.

## Decided against

- **Game engine (Unreal, Unity, Godot):** rewriting every rule from v1–v7, desktop only,
  and the effect only on raytracing GPUs.
- **Raytracing only in a photo mode:** the user wants it while editing.
- **Real displacement:** moves the actual geometry, so needs very dense meshes; normal
  maps and POM instead.

# C. Presenting the work (done 2026-12-13, v22: projects, room names/areas, dimensions, reference image; print/PDF, scale bar and north arrow on the end list)

What an architect needs to show their work: a 2D plan view with dimensions, room names
and areas, a reference image to trace over (a sketch or plot plan), and more than one
saved project (today one house in browser storage, plus export and import).

# D. Neighbourhood challenge (last; asked by the user 2026-12-12) - done in v23 (2026-12-13)

A challenge mode: build a house that fits its neighbourhood and its climate.
- **Roads:** one or more streets past the lot, straight or meeting at a junction.
- **Neighbours:** simple dummy houses on the lots around, in clay or cardboard (one plain
  model material), so the user's house is judged among them.
- **Simple and modern** in spirit: the challenge prompts plain forms, not decoration.
- **Where it is:** sunrise and sunset directions (the sun's path over the day and the year),
  and the prevailing wind direction, shown on the site so openings, overhangs and the plan
  can answer them.
- Builds on the Site step (A11) and the Sun step (B3); details are grilled when it starts.

## After the roadmap: Optical Glass House reference build (asked by the user, 2026-12-13) - done in v24 (reference house `optical-glass`, SPEC 24e)

Once everything above is built, build the Optical Glass House (Hiroshima, Hiroshi Nakamura & NAP) in the builder as a reference house: the glass-block street screen with the garden court behind it, the house glazed onto the court, the rooms and light wells behind. Check its real dimensions and plan against published sources first (not from memory). The user checks it afterwards.

# E. The user's list after building on the live version (2026-12-28)

The user built a whole house on the live version (v54) and wrote down what went wrong and what they wished for. F2, F3 and F4 are not from the user's words: they were found afterwards in pictures of that house; F8 and F9 were found while v57 was built. "Today" was read from the code on 2026-12-28; nothing was measured in the running game. The order at the end is agreed (the user, 2026-12-28: "Yes, that order"); each step still starts with its own grilling round.

## Faults

| # | Fault | Today | Where it goes |
|---|---|---|---|
| F1 | Paint and textures are a mess around holes, most of all at the slabs | Two causes. The foot of an upper wall, one slab thick, is always drawn in the default white where no slab lies against it (`WallMeshes`, `RestPieces`), and no card or brush reaches it. And every slab of a storey shares one paint for its outside edge, its underside and the rim of every hole (`Level.slabEdge`): painting one rim paints them all | Done with v56 |
| F2 | (found) Pieces stand in front of the glass of a window two storeys high | Only the wall that carries the window is cut. The walls that meet it at the corner and the slab's edge are not | Done with v56; the slit it left between two floors closed after it |
| F3 | (found) A low flat roof's edge runs on along a slantwise wall of the taller part and ends in a point | As the rules say: only a pitched roof's edge stops at a taller wall (SPEC v49 rule 11, v51 rule 14); a flat roof's overhang runs on until it meets the wall. Whether it should is the user's taste | Roofs, with W8 |
| F4 | (found) A balcony floor does not lie straight along a slantwise wall | At a corner a point can catch where one wall's face crosses the dashed line on past another wall, a few centimetres beside the corner the two faces make (`pickSnap`; replayed). The corner of the faces should win | Done with v56 |
| F5 | The grid cannot be seen where a floor lies | The grid is drawn 5 mm over the level and the tops of the floors lie at 10 mm or more, so they cover it | Done with v56 |
| F6 | Roofs still flicker where they meet (z-fighting) | Two roofs can have a face in one plane, and nothing cuts them against each other. The user knows that fusing is not built yet | With fusing |
| F7 | The railing of an opening in a floor cannot be changed | Live: on or off, and its finish. v55: click it and pick a style and handrail from the pictures | Done, live with v55 |
| F8 | (found) The lower edges of a gable roof get thicker as soon as the first dormer stands on it, on both sides | Seen on the live version and on v57 alike (2026-12-30). A plain gable's slopes end square to themselves; with a dormer both are built the way the other roofs' are, whose lower edges are always upright, so more of them shows (`roofGeometry.ts`: in `gableSolids`, `gablePieces` against `holedSolids`) | Roofs, with W8 |
| F9 | (found) The edge boards at the front of a dormer's roof are speckled and flicker as the view turns | Seen on the live version and on v57 alike (2026-12-30). The dormer's front wall goes up to the very top of its roof, and the roof's own front edge lies in the same plane, so the two are drawn through each other; the tops of its side walls lie in its roof in the same way (`dormers.ts`: `dormerParts`) | Roofs |
| F10 | (found) A door whose Depth is set to the face its leaf does not hang on stands with the leaf apart from its frame, and the garden is seen between | Seen 2026-12-31 on the wooden Door and the glass door alike; Door did so before v57. Through the 5 mm beside the wooden Door's leaf one sees into the room, a light line down its side: closed on the glass door, not on Door. Plan also shows no swing for any door | Doors and windows |

## Wishes

| # | Wish | Today | Where it goes |
|---|---|---|---|
| W1 | Lower roof pitch | 15° is the least, 60° the most. Gable, shed, butterfly and hip build without an error far below that; how they look and meet walls, beams and dormers there is not checked yet | Done with v56: from 5° |
| W2 | Roofs that reach further out | 1 m is the most | Done with v56: to 2 m |
| W3 | Taller doors | Doors stop at 2.6 m; windows go up to 6 m in the card | Done with v56: to 4 m |
| W4 | Hold a key and nothing snaps; more freedom when placing walls, better snapping | Ctrl stops the catching on other parts, but every point still lands on the grid (walls 0.25, 0.5 or 1 m; shapes 0.1, 0.25 or 0.5 m). The user suggests Alt; Alt picks a finish up in the paint tool, and the fusing plan has Alt + drag for moving one wall alone, so moving one wall alone gets another way: Alt it is (the user, 2026-12-28) | The key first; the rest with fusing |
| W5 | Paint one side of a wall or all its sides at once; walls first, a better painting mode | The brush paints one part at a time. Near it in the plan for the new screen: Shift paints a whole room or the whole outside. One side or all sides of a wall is new | New screen |
| W6 | See the storey above while working on the one below, so that a roof is easier to place | Everything above the storey in hand is hidden. In the plan for the new screen: with a roof in hand the whole house shows, and whatever can be seen can be clicked on any storey. Showing the storey above at other times is new | New screen |
| W7 | Pull part of a roof, and the roof itself decides whether it is a shed, a gable or flat | The kind is picked first (seven kinds); gable, shed and butterfly need a straight rectangle | Roofs |
| W8 | More kinds of roof edge, alike all round the house, still adjustable | Overhang per edge, slab thickness and one finish for the ends. Agreed already: edges with gutters, and chimneys | Roofs |
| W9 | Windows that follow the roof: pull one side higher for a slanted window or a triangle | Rectangle, arch and round only | Doors and windows |
| W10 | A garage door | None; it can only be faked with a Niche or a cut | Doors and windows |
| W11 | More doors: frameless, taller and so on. After trying them (2026-12-29): the glass door needs detail such as a handle, and perhaps sliding doors | Door and double door, one frame, a 5 cm brass cube for a handle; the glass door slides by the rules and is drawn as a window | The sliding door, handles for all doors (agreed 2026-12-30) and a glass door that swings (agreed 2026-12-31): live since 2026-12-31, in v57. The others: doors and windows, with a setting for the side the hinges are on (a mirrored door needs it too) |
| W12 | More railings, and much better models | v55 brings four finished styles beside Plain; more kinds after it | v55, then more |
| W13 | Brick that looks like brick (normal maps or parallax) | Photo textures have normal maps in the New look. Parallax was measured in v33 and left out: cheap, but plain only from close by (DECISIONS "v33 result"). The user asks for it, so it opens again, with pictures of both | Looks |
| W14 | Facades placed by themselves, with no wall behind | Only as a railing of the kind Screen, up to 6 m; it closes no room | Looks |
| W15 | More variety in trees and bushes (read as a wish; to be confirmed) | Six shapes for trees, four for shrubs, each plant grown on its own (v52) | Looks |

## Order (agreed 2026-12-28)

1. **v55, the stairs**: live since 2026-12-28 (main 8236ae8).
2. **v56, repairs and limits**: live since 2026-12-29 (main 55ea41e); the slit under tall windows the same day (main 6131b22).
3. **v57, the new screen** (agreed 2026-12-27), with W5 and W6, in three parts. **Part 1, the screen,** with the sliding door and the new handles: live since 2026-12-31 (main b7b930e). **The glass door that swings:** live since the same day (main 12dcb60). Still to come: the stop when a part is taken while the house loads on a first visit, part 2 (building), part 3 (paint).
4. **v58, fusing** (agreed), with F6 and the rest of W4.
5. **Roofs**: W7, W8, F3, F8 and F9.
6. **Doors and windows**: W9, W10 and W11.
7. **Looks**: W13, W14, W15 and more railings (W12).

What differs from the order agreed on 2026-12-27 (stairs, new screen, fusing, then doors and windows, furniture, roof edges): step 2 is new, roofs come before doors and windows, and furniture has no place on this list yet.
