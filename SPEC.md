# House Builder v1: spec

Source of truth for every builder. Agreed with the user in a grill on 2026-12-05. If something here is unclear or contradicts the code, stop and report; do not invent.

An original house-building game in the genre of build modes in life-sim games. Use our own name, art and models only. Do not copy any existing game's assets, names or UI.

## Stack (pinned, checked 2026-12-05)

Vite 8, React 19.3, TypeScript, three 0.187, @react-three/fiber 9.8, @react-three/drei 10.7, @react-three/postprocessing 3.2 (+ postprocessing 6.39), zustand 5, vitest 5. No other runtime dependencies without asking the orchestrator. Look up any library API in context7 before using it.

Scripts in `package.json`: `dev` (port 5190, strictPort), `build` (`tsc -b && vite build`), `typecheck` (`tsc -b --noEmit` or equivalent), `lint`, `test` (`vitest run`).

## World

- Units are metres. Ground plane is x/z, y is up. `Vec2 = { x: number; z: number }`.
- The lot is 24 × 24 m, x and z in [-12, 12]. Nothing may be placed outside it.
- Walls are 3.0 m tall (`WALL_HEIGHT`) and 0.15 m thick (`WALL_THICKNESS`), centred on their segment.
- All constants live in `src/core/constants.ts`.

## Document (saved state)

```ts
type Id = string                       // crypto.randomUUID()
type Side = 'left' | 'right'           // left = left of the direction a→b, seen from above
type WallColor = 'chalk' | 'sand' | 'sage' | 'clay' | 'slate' | 'ink'          // 6
type FloorMaterial = 'oak' | 'tile' | 'stone' | 'concrete'                      // 4
type OpeningKind = 'door' | 'doubleDoor' | 'windowSmall' | 'windowTall'

interface Wall { id: Id; a: Vec2; b: Vec2; bulge: number /* always 0 in v1; v2 curves */; paint: Record<Side, WallColor> }
interface Opening { id: Id; wallId: Id; kind: OpeningKind; offset: number /* metres from wall.a to the opening centre */; flip: boolean }
interface FloorShape { id: Id; nodes: Vec2[]; material: FloorMaterial }
interface RoofShape { id: Id; nodes: Vec2[]; style: 'flat' | 'gable'; pitchDeg: number; ridgeAlongFirstEdge: boolean }

interface HouseDoc {
  version: 1
  walls: Record<Id, Wall>
  openings: Record<Id, Opening>
  floors: Record<Id, FloorShape>
  roofs: Record<Id, RoofShape>
}
```

Rooms are **derived** from walls (never stored). New walls are painted `chalk` both sides.

## Opening sizes

| kind | width | height | sill (bottom above floor) |
|---|---|---|---|
| door | 0.9 | 2.1 | 0 |
| doubleDoor | 1.6 | 2.1 | 0 |
| windowSmall | 0.8 | 0.8 | 1.2 |
| windowTall | 0.8 | 1.6 | 0.6 |

## Architecture and file ownership

Each feature lives in its own folder and owns only that folder. The foundation creates every folder with a stub so parallel builders never edit the same file.

```
src/core/        constants, types, store (doc + history), ui store, save, geometry, snap   ← foundation
src/scene/       Canvas, diorama, lights, camera, grid, effects, ground pointer            ← foundation
src/hud/         toolbar, options card, toasts, file menu                                  ← foundation
src/features/walls/     wall + room tools, wall meshes with holes, graph.ts, rooms.ts, cutaway ← walls builder
src/features/openings/  door/window tool + models                                          ← openings builder
src/features/floors/    floor node tool, auto room floors, floor meshes, node editing       ← floors builder
src/features/roofs/     roof node tool, roof meshes, node editing                           ← roofs builder
src/features/paint/     paint tool                                                          ← paint builder
src/features/registry.ts imports the five FeatureDefs; written once by the foundation, never edited by builders
```

Every feature folder exports from `index.ts` a `FeatureDef`:

```ts
interface ToolDef { id: ToolId; label: string; hotkey: string /* '1'..'7' */; Options?: React.FC /* rendered in the options card */ }
interface FeatureDef {
  tools: ToolDef[]
  Layer: React.FC      // always mounted inside <Canvas>: renders this feature's doc objects, previews and handles
}
```

`ToolId = 'select' | 'wall' | 'room' | 'opening' | 'floor' | 'roof' | 'paint'`, hotkeys 1..7 in that order. `select` belongs to the foundation.

### Stores (foundation)

- `useHouse` (zustand): `doc`, `commit(label, mutate: (draft: HouseDoc) => void)` which snapshots the doc into history (cap 200), `undo()`, `redo()`, `canUndo`, `canRedo`, `load(doc)` (clears history). Every doc change goes through `commit`, exactly one commit per user action (a drag is one action, committed on release).
- Generic operations in the store: `deleteWall(id)` (also deletes its openings), `deleteShapeNode(kind: 'floor'|'roof', id, index)` (refuses below 3 nodes, returns false), `deleteSelection()`.
- `useUI` (zustand, not saved, not in history): `tool`, `cutaway: 'up'|'cutaway'|'down'`, `focusBlur: boolean`, `selection: { kind: 'wall'|'opening'|'floor'|'roof'; id } | null`, `hoveredNode: { kind: 'floor'|'roof'; id; index } | null`, `pointerWorld: Vec3 | null` (for depth of field), toolbar options per tool (current opening kind, floor material, roof style, pitch, paint colour), `toast(message)`.

### Input (foundation)

- Click priority: openings and node handles call `stopPropagation()` on their pointer events so the wall or ground behind them does not also react. A select-tool click on empty ground clears the selection.
- `pointerWorld` is updated transiently (a mutated `Vector3` read in `useFrame`, or `useUI.setState` without subscribers re-rendering), never in a way that re-renders React on every mouse move.
- `useGroundPointer(height = 0)` gives tools the pointer's world point on the plane `y = height`, plus down/move/up/click with the left button only, as R3F events on an invisible catch plane over the lot. Feature meshes (walls, shapes) can also take their own R3F pointer events; tools decide.
- Keyboard: `1..7` tools, `R` rotate (tool-defined), `Del`/`Backspace` delete (see below), `Esc` cancel the tool's in-progress action (tools subscribe via `useToolKey`), `Enter` confirm (tools subscribe), `Ctrl+Z` undo, `Ctrl+Y` and `Ctrl+Shift+Z` redo, `T` toggle top-down, `C` cycle cutaway, `B` toggle focus blur. Ignore keys while an input element has focus.
- Delete: when the floor or roof tool has an in-progress shape, `Backspace` removes its last node (tool handles it). Otherwise `Del`/`Backspace`: if `hoveredNode` is set, delete that node; else delete the selection.

### Snapping (`src/core/snap.ts`, pure, tested)

- `snapToGrid(p, step)`: round x and z to the step.
- `snapToPoints(p, points, radius = 0.3)`: nearest point within radius, else null.
- `clampToLot(p)`.

## Scene and look (foundation)

Miniature diorama, warm and toy-like.
- The lot is a thick block (1.2 m deep) with a grass-green top and a layered soil side (two or three bands), floating on a soft warm background (no horizon).
- Warm low sun (directional, soft shadows with a shadow map covering the lot), a hemisphere fill.
- Grid: 1 m lines over the lot, faint; 0.5 m sub-lines appear only while the floor or roof tool is active. Grid lines sit just above the grass.
- Effects (EffectComposer): `DepthOfField` with `target` set to `pointerWorld` (fallback: lot centre) so the area under the cursor is sharp and the rest falls off; a subtle `Noise` grain; `B` turns the blur off. Check props in context7 first.
- Palette, two calm + one pop: cream/sand and sage are calm, terracotta `#d2693c` is the pop, used for the active tool, selection highlight and primary button only. Invalid placement is red `#e5484d` at 50% opacity.

Camera: perspective, orbit around the lot centre. Right-drag orbit, middle-drag pan, wheel zoom (distance 6–60 m), polar angle 10°–80°, left button never moves the camera. `T` toggles a top-down view (polar 0, smooth transition, toggles back to the previous view).

## HUD (foundation)

- Bottom-centre frosted pill toolbar (blur + saturate + subtle noise + light rim): one button per tool (icon and label; its hotkey only in the tooltip and `aria-keyshortcuts`, not drawn on the button since 2026-12-18), active tool in the pop colour. Buttons at least 44 px.
- Bottom-left floating options card (no outline, soft drop shadow) showing the active tool's `Options`.
- Top-right small cluster: undo, redo, cutaway mode, blur toggle, export, import.
- Toasts bottom-centre above the toolbar, 2.5 s.
- Grotesk UI font (system stack is fine: `Inter, system-ui`).

## Save (foundation)

- Autosave the doc to `localStorage['house-builder:doc']` 300 ms after any change; load it on start.
- Export downloads `house.json`; import reads a file chosen by the user.
- `parseDoc(json): HouseDoc | Error` validates shape and `version === 1`; a bad file or bad storage shows a toast and leaves the current doc unchanged (bad storage → start empty).

## Walls (walls builder)

Wall tool:
- Press, drag, release. Both ends snap to 1 m grid points inside the lot. The drag locks to the dominant axis (v1 walls are axis-aligned). A live length label follows the drag.
- Zero length → nothing. Release outside the lot → clamped to the lot.
- The new wall is split where it crosses or touches existing walls, and existing walls are split where the new wall's ends or crossings land on them, so every junction is an endpoint (`src/features/walls/graph.ts`, pure, tested).
- Parts that overlap an existing collinear wall are not duplicated.
- Openings on a wall that gets split move to the piece that contains them, with the offset recomputed. If a split point falls inside an opening's span, the whole placement is invalid: the preview turns red and release does nothing.
- One commit per drawn wall (all splits included).

Room tool: drag a rectangle (grid-snapped corners) → its four sides go through the same insertion as the wall tool, as one commit. A rectangle with zero width or depth → nothing.

Rooms (`src/features/walls/rooms.ts`, pure, tested, exported from the walls `index.ts`; the floors builder imports it): faces of the planar wall graph, the outer face dropped, faces under 0.5 m² dropped. Returns `{ id: string /* stable: sorted wall ids joined */; polygon: Vec2[]; wallIds: Id[] }[]`.

Wall meshes: each wall is built from boxes around its openings' holes (left, right, below sill, above head). Each long side uses its own paint colour; ends and top use chalk. Selected wall gets a pop-colour outline or tint.

Cutaway (`C`): `up` = 3.0 m; `down` = all walls 0.3 m; `cutaway` = with `c` = centre of the walls' bounding box, cam = camera xz, for each wall with midpoint `m` and unit normal `n` pointing away from `c`, the wall drops to 0.3 m when `dot(m - c, cam - c) > 0` and `dot(n, normalize(cam - m)) > 0.2`. Walls export `useWallCutHeight(wallId): number` (3.0 or 0.3) from `index.ts`; the openings feature uses it to hide any opening whose top is above the cut height. Roofs are hidden when cutaway is `cutaway` or `down`, unless the roof tool is active (the roofs feature reads `useUI().cutaway`).

Select tool on walls: click a wall selects it; `Del` deletes it (with its openings).

## Openings (openings builder)

- Choose a kind in the options card. Hovering a wall shows a ghost of the opening, snapped along the wall in 0.25 m steps, centred under the cursor.
- Valid only when its span `[offset - w/2, offset + w/2]` lies within `[0.15, length - 0.15]` and does not overlap another opening on that wall. Invalid → red ghost, click does nothing.
- Click places it (one commit). `R` toggles `flip` (which side a door leaf and frame face).
- Models: simple, original, low-poly: frame + door leaf with a handle; windows with frame, sill and glass (slightly transparent, light tint).
- The wall builder already cuts the hole; openings only render the frame, leaf and glass.
- Select tool: click selects an opening; `Del` deletes it; dragging a selected opening along its wall moves it (same validity, committed on release).

## Floors (floors builder)

- Auto floors: every room from `src/features/walls/rooms.ts` gets an `oak` floor at y = 0.01, derived, not stored.
- Floor tool: click places nodes on the ground. Snap to wall endpoints within 0.3 m first, else the 0.5 m grid, clamped to the lot. A preview line follows the cursor.
- Clicking the first node (within 0.3 m) or `Enter` closes the shape when it has ≥ 3 nodes. A click on the same spot as the last node is ignored. `Backspace` removes the last node; `Esc` cancels.
- A shape that crosses itself, or has zero area, shows red and cannot close.
- Closed → one commit creating a `FloorShape` with the current material. Rendered at y = 0.02 (above auto floors), triangulated with `THREE.ShapeUtils`.
- Select tool: click a floor selects it and shows node handles. Drag a handle (same snapping) to reshape, committed on release; invalid result → red, release reverts. Hovering a handle sets `hoveredNode`.
- Four materials, each with a simple procedural canvas texture (planks, tiles, flagstones, concrete) so they read at a glance.

## Roofs (roofs builder)

- Roof tool: like the floor tool, but nodes sit on the plane y = 3.0 (`WALL_HEIGHT`): snap to wall endpoints within 0.3 m first, else the 0.5 m grid. Show a faint vertical guide from each node to the ground.
- Options: style `flat` | `gable`, pitch 15–60° (default 35), `R` toggles `ridgeAlongFirstEdge`.
- `gable` is allowed only when the shape has exactly 4 nodes forming a rectangle (each corner 90° ± 1°). Otherwise gable is greyed out in the options card and a gable shape cannot close (red).
- Every roof gets a 0.3 m overhang: the outline is offset outward (miter joins, miter length capped at 2× the overhang).
- Flat: a 0.2 m slab on top of the walls, edges with a slightly darker trim.
- Gable: two slopes meeting at a ridge over the rectangle's centre line, parallel to the first edge when `ridgeAlongFirstEdge`, otherwise to the second edge; the triangular gable ends are filled with chalk wall material. Roof surface in a warm terracotta-brown with a simple procedural shingle texture.
- Same select, node drag, node delete and validity rules as floors.

## Paint (paint builder)

- Choose one of the 6 colours in the options card.
- Hovering a wall highlights the side under the cursor (the side the hit point is on). Click sets `wall.paint[side]` (one commit). Painting a side that already has that colour does nothing (no commit).

## Rules for every builder

- Work only in the files your brief owns. Need a change elsewhere? Stop and report it.
- Run `npm install` in your worktree first. Do not run the dev server (parallel worktrees would collide on port 5190); the orchestrator checks the browser.
- Your checks: `npm run typecheck`, `npm run lint`, `npm test`. Paste their real output in your report.
- Commit your work on your branch with a clear message when the checks pass.

## Done for v1

In the browser: build a closed house with the room tool and extra walls, place a door and windows, see the auto floor, add a custom patio floor, add a gable roof, paint walls, undo and redo every one of these, reload and see it all again, export and re-import it. No console errors. Typecheck, lint and tests pass.

# v2: diagonal and curved walls

Settled with the user in a grill on 2026-12-05 (Q1–Q16). Everything above still holds unless a rule here replaces it. Docs stay `version: 1`: `bulge` already exists, so v1 saves load unchanged.

## The curve model (walls builder)

- A wall is a circular arc from `a` to `b`. `bulge` is its signed sagitta in metres: the arc's midpoint is `chordMidpoint + wallLeftNormal(wall) * bulge` (positive bows toward the chord's left side). `bulge = 0` is a straight wall. `|bulge| ≤ chord / 2` (a half circle at most).
- `wallLength(wall)` is the arc length. Every `along`/`offset` in the app is measured along the arc from `a`. `wallDirection` and `wallLeftNormal` stay chord-based.
- Sampling (meshes, rooms, polylines): `n = max(1, ceil(arcLength / 0.25), ceil(sweepDegrees / 7.5))` equal segments; a straight wall is 1 segment.
- Exports added to `src/features/walls/index.ts` (pure, tested): `wallPointAt(wall, along): Vec2`, `wallTangentAt(wall, along): Vec2` (unit, a→b sense), `wallLeftNormalAt(wall, along): Vec2`, `wallMidpoint(wall): Vec2` (on the arc), `wallPolyline(wall): Vec2[]` (a..b, sampled as above), `flatOpeningFits(wall, offset, width): boolean`, `openingPlacement(wall, offset, width): { center: Vec2; rotationY: number }`.
- A flat opening on a curve sits on the chord between the arc points at `offset ± width/2`; `openingPlacement` gives that chord's centre and the `rotationY` that lays local +x along it (same convention as `wallRotationY`). It fits when the arc bows at most 0.05 m from that chord: `r·(1 − cos(width / 2r)) ≤ 0.05`. Straight walls always fit.
- `WallHit.along` is the arc length to the closest arc point; `side` is `left` when the hit lies on the `wallLeftNormalAt(along)` side.

## Drawing (walls builder)

- Wall tool: the drag direction snaps to the nearest multiple of 45°. The end is the grid point on that ray nearest the pointer's projection onto it (diagonal steps are (1, 1) m). Holding Shift: the end is simply the nearest grid point (any angle). Clamped to the lot along the ray: the last grid point on the ray inside the lot.
- Label: axis walls `"4 m"`; others `"4.24 m · 45°"` (length to 2 decimals, trailing zeros trimmed; angle of a→b from +x, rounded, 0–179°).
- Room tool: unchanged (axis-aligned rectangles).
- Walls are never drawn curved; they are bent afterwards.

## Bending (walls builder)

- Select tool, wall selected: a pop-colour handle (sphere, ~0.18 m radius and at least 14 px across on screen, drawn over everything) at the arc's midpoint, at the wall's current top (cut height). Only the selected wall has one.
- Drag the handle: the pointer ray meets the horizontal plane at the handle's height (the wall's current top); `bulge` = signed distance of that point from the chord's midpoint along `wallLeftNormal`, snapped to 0.25 m, clamped to ±chord/2; within ±0.125 m it is 0. While dragging, the wall shows bent (red if invalid) with a label `"6.1 m · bow 1 m"` (arc length; |bulge|).
- Release: one commit `"Bend wall"` if the result is valid and changed; otherwise revert (a toast says why when invalid). Double-click the handle: straighten (`bulge = 0`), same validity, one commit.
- Valid when: every opening on the wall stays valid at its same `offset` (end margins on the new arc length, no overlaps, `flatOpeningFits`), and no crossing created by the bend falls inside an opening's span on any wall.
- A bend that makes the wall cross or touch other walls splits them, exactly like drawing does (below). Junctions at the wall's own ends are unchanged.
- Esc during a drag reverts. A drag ended by a tool switch or deselection reverts.

## Junctions and rooms (walls builder)

- `insertWalls` and a new pure `bendWall(doc, wallId, bulge): InsertResult` work with arcs: segment–arc and arc–arc crossings and touches are split points; a split arc becomes arcs on the same circle (each piece's bulge recomputed from its sub-sweep: `r(1 − cos(Δθ/2))`, signed). Openings move to the piece that holds them, offsets recomputed along the arc. A split inside an opening's span → `{ error }`, nothing changes.
- A new arc that runs along an existing arc of the same circle is not duplicated (the covered stretch is skipped), as for straight overlaps.
- Two walls may join the same two points (two half circles make a round room). Rooms (`computeRooms`) must allow that: edges at a vertex are ordered by their outgoing tangent angle; equal tangents are ordered by curvature. A room's polygon is the sampled arcs (`wallPolyline`, in walk order, no repeated points). Room ids stay the sorted wall ids.
- Wherever two walls share an endpoint, their end tangents must be at least 30° apart. A wall, a Room tool side or a bend that would make a sharper junction (a crossing or a tangent touch included) is invalid: the ghost or preview turns red, release does nothing, and a toast says `"Walls can't meet at less than 30°"`.
- `useRooms` recomputes only when wall geometry changes (ids, `a`, `b`, `bulge`), not on every commit.

## Wall meshes (walls builder)

- Straight and diagonal walls: boxes as v1. Curved walls: a band of the sampled arc, 0.15 m thick and centred, with each long side in its paint colour (`left` = the `wallLeftNormalAt` side) and chalk top and ends. Over an opening's span the band is replaced by a flat chord piece holding the hole (below sill, above head), so the frame sits flush.
- Joins: where exactly two walls meet, both are mitred along the bisector of their end tangents; a mitre may reach at most 2 × wall thickness past the junction, beyond that the corner is cut flat. Where three or more meet, the two closest to opposite tangents run through and the others butt against them without poking through their far face. No gaps seen from above, no z-fighting overlaps. Axis-aligned houses look as in v1, except that a corner of exactly two axis walls is mitred too, so each face keeps its own paint up to the corner edge and no end face shows; tees and crossings keep v1's square ends.
- Cutaway: a curved wall is one piece; its test uses `wallMidpoint` and `wallLeftNormalAt(length/2)`.

## Openings on diagonal and curved walls (openings builder)

- Placement and drag work on any wall. `offset` is along the arc. Valid when v1's rules hold on the arc length and `flatOpeningFits`. The frame, leaf and glass use `openingPlacement`.
- Dragging along any wall: intersect the pointer ray with the horizontal plane at the opening's centre height; `along` = `wallClosestAlong(wall, point)`, snapped as v1.

## Floors, roofs and paint (shapes builder)

- Floor and roof nodes snap (within 0.3 m) to wall ends and to the arc midpoint of every curved wall, before the grid.
- Auto floors follow curves automatically through the sampled room polygons.
- Paint: hover and click use `WallHit.side`; the preview patch on a curved wall follows the arc (a thin band, not a flat box).

## v1 fixes in v2 (fixes builder)

- Wheel zoom: one ordinary notch (`deltaY` 100) changes the camera distance by about 12% (v1: about 5%). Distance limits unchanged.
- Doors and windows stop and use pointer events only under the select, opening and paint tools; under wall, room, floor and roof they neither react nor block what is behind them.
- Auto floor geometry is rebuilt only when that room's polygon changes.

## Done for v2

In the browser, blur on and blur off: an L-shaped house with one 45° corner; a window on that diagonal wall; a round tower from two half-circle walls, with a door; a curved wall crossing a room and splitting it into two rooms; auto floors following the curves; a gable roof on a 45° rectangle. It looks right from every side; undo, redo and reload restore it exactly. The three fixes are confirmed in the browser. Typecheck, lint, tests and build pass.

## v3: curved roofs, holes and windows, columns (grilled 2026-12-05)

Storeys and floor height are v4 (own grill). Phase A (orchestrator, on `main`) settled the shared ground below; builders work only in their own folder.

### Phase A (done, on main)

- Save format `version: 2`. `parseDoc` reads v1 and v2; a v1 house migrates on load and looks unchanged: each opening `kind` becomes `OPENING_PRESETS[kind]` (size, sill, fill, `classic`, panes; the tall window is 1 × 2 panes); each roof gets `bulges` all 0, `overhang` 0.3, `baseOffset` 0, `slabThickness` 0.2; `columns` is `{}`.
- `Opening` = place (`wallId`, `offset`, `flip`) + `OpeningSpec` (`width`, `height`, `sill`, `fill: 'none'|'door'|'doubleDoor'|'glass'`, `style: 'classic'|'modern'`, `panes: { across 1..4, down 1..3 }`). `style` and `panes` matter only for glass.
- `RoofShape` gains `bulges` (one per edge, edge i = nodes[i] → nodes[i+1 mod n], same meaning and sign as `Wall.bulge`), `overhang` (0..1), `baseOffset` (−1..1, metres from `WALL_HEIGHT`), `slabThickness` (0.1..0.5, flat only); `RoofStyle` adds `'cone'`. A roof outline is ≥ 3 nodes, or exactly 2 nodes joined by two curved edges.
- `Column { id, at, section: 'square'|'round', width 0.1..0.6, height 0.5..6 }` in `doc.columns`; `ToolId` `'column'` on hotkey 8; `SelectionKind` `'column'`. Generic delete works for columns.
- `useUI`: `openingPreset` + `openingSpec` (`setOpeningPreset` resets the spec, `setOpeningSpec(patch)`), `roofSettings` (`overhang`, `baseOffset`, `slabThickness`; `setRoofSettings`), `columnSettings` (`section`, `width`, `height`; `setColumnSettings`).
- `FeatureDef.selectionOptions`: a feature may give a card (`{ label, Options }`) per selection kind; under the select tool, a selected object's card replaces the hint.
- `Room.outline: { nodes, bulges }`: the room boundary as corners and edges, wound like `polygon`, straight runs through a junction merged. Walls export `arcOf`, `curvePointAt`, `curveClosestAlong`, `curveLength`, `curvePolyline` for any `{ a, b, bulge }`.
- `store.deleteShapeNode` on a roof joins the two edges at the removed node into one straight edge.
- `OPENING_END_MARGIN` is 0.1 m.

### Roofs (roofs builder)

- **Curved edges.** Select tool, roof selected (not gable): a handle at each edge's middle. Dragging it sets that edge's bulge like a wall bend (horizontal plane at the roof's base height, signed distance from the chord midpoint along the chord's left normal, snapped 0.25 m, clamped ±chord/2, 0 within ±0.125 m). If a wall joins the same two points (ends within 1 cm) and the dragged bulge is within 0.3 m of that wall's bulge (sign matched to the edge's direction), it snaps exactly to it. One commit `"Bend roof edge"` on release; invalid (outline crosses itself) shows red and reverts. Double-click straightens. Esc reverts.
- **Node snapping** (draw and drag): wall ends, curved-wall arc midpoints and column centres within 0.3 m, then the closest point on any curved wall within 0.3 m, then the 0.5 m grid; on the lot. Dragging a node keeps its edges' bulges, each clamped to ±(new chord)/2.
- **Roof this room.** Roof tool options: mode `Points | Room`. In Room mode, hovering a closed room (pointer on the plane at `WALL_HEIGHT`, inside the room polygon) fills it with the preview; click creates a roof from `room.outline` with the current style and settings, one commit `"Roof room"`. Style rules: gable needs the outline to be a 4-point rectangle with straight edges; cone needs a circle. If the chosen style does not fit, the preview is red, the click does nothing and a toast says why. The roof is a one-time copy; moving walls later does not move it.
- **Cone.** Allowed only when the outline is one full circle: every edge curved, all on the same circle (centres and radii within 1 cm). Surface from the overhung circle up to an apex over the centre, slope = pitch; shingled like the gable slopes, a thin underside. Bending an edge or moving a node so it stops being a circle: red, release reverts.
- **Overhang** follows arcs: an arc edge offsets as an arc. Flat and cone roofs with curved edges must look round (sample arcs as walls do), not faceted into a few chords.
- **Settings.** Every roof: `overhang` 0..1 (step 0.05; to 2 since v56 rule 17), `baseOffset` −1..1 (step 0.05); gable and cone: pitch 15..60° (from 5 since v56 rule 17); flat: `slabThickness` 0.1..0.5 (step 0.05). The roof tool's card sets them for new roofs (`roofSettings`); a selected roof's card (select tool) edits that roof, one commit per change (a slider commits once when released). Gable is greyed out unless the outline is a straight 4-point rectangle; cone unless a circle.
- **3D handles** on the selected roof: a ridge handle (gable: middle of the ridge; cone: apex) dragged up or down sets the pitch (snapped to 1°, 15..60; from 5 since v56 rule 17); an eave handle at the middle of the first edge's outer edge, dragged outward or inward, sets the overhang (snapped 0.05, 0..1; to 2 since v56 rule 17). One commit on release, Esc reverts.
- Node delete: ≥ 3 nodes stay, or 2 with both edges curved; gable refuses as v1; a cone refuses any delete. Undo, redo and reload restore everything.

### Openings (openings builder)

- **Hole rules.** Span ≥ 0.1 m from both wall ends; no overlap with other openings on the wall; width and height ≥ 0.3; `sill + height ≤ 2.9`; doors and double doors: `sill` 0, height 1.9..2.6 (to 4 since v56 rule 17), width ≥ 0.6 (door) or ≥ 1.0 (double door); glass and holes: `sill ≥ 0`. On curves `flatOpeningFits` as v2. Anything that breaks a rule is red and is not committed.
- **Resize handles.** Select tool, opening selected: a handle on the left edge, right edge and top edge, and (not for doors) the bottom edge, at the wall's faces, drawn over the wall. Dragging moves that edge along the wall (left/right; the opposite edge stays put, so the offset moves by half the change) or up/down (top changes height; bottom changes sill and height together, the top stays). Edge positions snap to 0.1 m. Red while invalid; release commits `"Resize <fill label>"` or reverts; Esc reverts.
- **Options card** (opening tool, and the selected opening's card under select): preset row (door, double door, small window, tall window: sets the whole spec), fill (`Hole | Door | Double door | Glass`), width / height / sill steppers (±0.1), and for glass: style `Classic | Modern`, panes across 1..4 and down 1..3. Choosing a door fill sets sill 0 and clamps height and width into the door limits. On a selected opening each change is one commit; a change that would break a rule is refused with a toast saying why.
- **Looks.** Hole: nothing in it; the cut faces show the wall. Classic glass: v1's wooden frame and ledge, with bars between panes. Modern glass: a 0.03 m dark steel frame (`#1f2226`, slightly metallic), no ledge, 0.02 m bars between panes, the same glass. Doors as v1, at their new size (leaf and handle placement scale with the hole).
- The ghost shows the spec being placed, at its size. Undo, redo and reload restore every change.

### Columns (columns builder)

- **Column tool** (hotkey 8): a ghost column follows the ground pointer, snapped to wall ends within 0.3 m, else the 0.5 m grid, on the lot. Click places one with `columnSettings`, commit `"Place column"`. The card: section `Square | Round`, width (0.1..0.6, step 0.05), height (0.5..6, step 0.1).
- **Look.** Dark steel (`#6e757d`, metalness 0.1, roughness 0.45: the scene has no environment map, so a darker or more metallic grey reads as flat black), casts and receives shadows, standing on the ground. Square = box; round = cylinder (24 sides). Under cutaway `down` a column is drawn at most 0.3 m tall, like walls.
- **Select tool.** Click a column to select it (pop-colour highlight as other features). Drag its body to move it (same snapping; one commit `"Move column"` on release). A handle on top sets height (vertical drag, snapped 0.1, 0.5..6); a handle on one side sets width (snapped 0.05, 0.1..0.6). Esc reverts a drag. Del deletes. The selected column's card edits section, width and height, one commit per change.
- Columns take pointer events only under the select tool; under other tools they neither react nor block. They never split walls or rooms and do not change auto floors. Placement is free: inside a room, outside, or overlapping a wall.

### Done for v3

In the browser, blur on and off: a round tower roofed with one click in Room mode as a cone; a flat roof with one curved edge along a curved wall; a gable with 0.6 m overhang whose pitch is changed by dragging the ridge; a bare hole and a modern 4 × 2-pane window resized by handles on one wall; a door made taller; a four-column carport with a flat roof snapped to the column centres; an old v2 save that loads looking unchanged. Undo, redo and reload restore every one. Typecheck, lint, tests and build pass.

## v4: storeys, stairs, flush roofs, roof-off view (grilled 2026-12-06, Q1–Q19)

Phase A (orchestrator, on `main`) settled the shared ground below; builders work only in their own folders.

### Phase A (done, on main)

- **Levels.** `HouseDoc.version: 3` gains `levels: Level[]` (`{ id, height }`, ground first, `levels[0].id === 'ground'`, 1..4 levels) and `stairs: Record<Id, Stair>`. `Wall`, `FloorShape`, `RoofShape`, `Column` and `Stair` each carry `levelId`; openings follow their wall. A level's base is the sum of the heights below it. Height 2.4..4.0 m, step 0.1, new levels 3.0.
- **Save.** `parseDoc` reads v1, v2 and v3. v1/v2 load as v3: one level `{ id: 'ground', height: 3 }`, everything on it, `stairs: {}`, and every roof's overhang moved from the wall centre line to the outer face: `max(0, overhang − 0.075)` (v1's 0.3 → 0.225), so the roof edge stays where it was. v3 rejects a `levelId` that names no level.
- **`core/levels.ts`.** `levelIndex`, `levelOf` (unknown → ground), `levelBase`, `levelHeight`, `levelTop`, `levelRelation` (`below | active | above`), `levelName` ("Ground", "Level 1"…), `levelContents`, `openingTopLimit(height) = height − 0.1`, `openingTopLimitOn(doc, id, height?)` (also − `SLAB_THICKNESS` when a level stands above), `tallestOpeningTop`. Hooks: `useActiveLevel()` → `{ id, index, base, height }`; `useLevelPlace(levelId)` → `{ base, height, relation }`; `currentLevel()` for handlers. Operations, one commit each: `addLevel(copyWalls)` (on top, becomes active; refused with a toast at 4; "Copy walls" copies the top level's walls with new ids and their paint, nothing else); `deleteLevel(id)` (not the ground; removes the level, everything on it and its walls' openings; the levels above drop; the level below becomes active; a non-empty level leaves a toast "Level N deleted" with an Undo button that undoes only while that delete is still the last change); `setLevelHeight(id, h)` (clamped; refused with a toast naming the level when an opening on it would keep less than 0.1 m of wall above); `stepActiveLevel(±1)`.
- **`useUI.activeLevelId`** (`setActiveLevel` clears selection and hover). If the level disappears (undo, load) it falls back to the ground. Tools create on the active level: walls (`insertWalls(doc, segments, levelId)`), floors, roofs (`NewRoofChoices.levelId`), columns.
- **`core/stairs.ts`.** `Stair { id, levelId, at (middle of the bottom step's front edge), dir 0..3 (+x, +z, −x, −z), width 0.9..1.2 }`. `stairRisers(h) = ceil(h / 0.18)` (17 for 3 m), `stairRise`, `stairLength(h) = (risers − 1) × 0.28` (4.48 m for 3 m), `stairFootprint(stair, h)` (4 corners: foot-right, head-right, head-left, foot-left). `ToolId 'stair'` on hotkey 9, `SelectionKind 'stair'`; `features/stairs` is a stub.
- **Walls contracts.** `useRooms(levelId)` / `roomsFor(doc, levelId)`: rooms of one level's walls only. `useWallCutHeight(wallId)` / `cutHeight`: the wall's drawn height *from its level's floor*: its level's height, or 0.3 m when cut; only the active level's walls are cut.
- **HUD.** Level stack top left (glass pill): "+" on top, then the levels top to bottom ("G" for the ground); the active one in pop. Clicking another level activates it; clicking the active one opens its card (Height stepper, "Delete level", disabled for the ground). "+" opens "Add level": `Empty | Copy walls from below`. PageUp/PageDown switch levels. Toasts may carry one action button.
- **Camera.** The orbit centre (and the camera with it) eases to the active level's base, so the angle and distance stay.
- **Cutaway cycle (C).** `up → roofOff → cutaway → down`; the button shows `Up | Roof off | Cut | Down`. Roof off: walls full, roofs hidden.
- **Overhang semantics.** `RoofShape.overhang` is measured from the outer wall face (0 = flush): offset from the outline = overhang + 0.075. Roof tool default stays 0.3.

### Levels and slabs (levels builder)

- **Walls per level.** Drawn at their level's base; graph splitting, junctions and rooms per level only. Above the active level: not drawn. Below: drawn full height, take no pointer events (tools and select see only the active level). Cutaway and Down act on the active level's walls only. Wall and room tools draw on the active level's base plane; ghosts and labels there.
- **Slabs.** Every room on an upper level gets an automatic floor slab: top at the level's base, 0.2 m thick, its outline the room outline pushed out to the walls' outer face (+0.075); its edge shows a 0.2 m chalk band outside the walls below. Drawn floors on upper levels are slabs too (same thickness), and may reach past the walls (balconies). A slab's underside is a plain chalk ceiling. A stair on the level below cuts its footprint out of every slab it lies under. Ground floors behave as before.
- **Floors per level.** The floor tool draws on the active level's base; floors of other levels follow the visibility rules of walls.
- **Paint** works on the active level's walls only.

### Stairs (stairs builder)

- **Stair tool (9).** Click sets the foot (snapped to the 0.5 m grid, on the lot), the pointer then picks the direction (snapped to 90°), a second click places it; Esc cancels. Ghost shows the whole stair; red when invalid: off the lot or crossing a wall of its own level (crossing walls of the level above is allowed). Commit `"Place stair"`.
- **Look.** `stairRisers(levelHeight)` steps rising exactly the level's height; open risers; oak treads (0.04 m) on two dark steel side rails (`#6e757d` as columns); casts and receives shadows; at its level's base.
- **Select.** Click selects (pop highlight); drag the body to move (same rules, `"Move stair"` on release; Esc reverts); the card sets width 0.9..1.2 step 0.05 (`"Edit stair"`); Del deletes. Visibility as walls (above hidden; below, answers the select tool only).

### Roofs, openings and columns per level (roofs builder)

- **Roofs** sit on their level: base = `levelTop + baseOffset`. Overhang from the outer wall face (offset = overhang + 0.075), so 0 is flush; gable ends are flush with the walls' outer face plus the overhang (no extra). Roof tool and Room mode work on the active level's top plane and rooms. Roofs above the active level are hidden; roofs of lower levels show (porch roofs) and answer the select tool only. Roof off and the Cut/Down modes hide roofs as in v3. A **flat** roof on a level with another level above is that level's terrace and hangs like its slab (fix, 2026-12-06: upright, it buried the upper walls' feet and its flush edge flickered against their faces): top at `levelTop + 0.005 + baseOffset` (over the wall tops, under the upper floor at +0.01), thickness down from there, edge 4 mm past the overhang (the upper slab's is 2 mm), so no two faces share a plane. Gables and cones stay upright.
- **Openings** draw and place at their wall's level base; the top limit is the level's height − 0.1 m (replaces 2.9), and − 0.3 m on a level with another above it, so an opening stays clear of that slab (user's call, 2026-12-06); a refusal toast names the limit ("Too tall: the top may reach 2.7 m here"). Adding a level is refused, with a toast, while an opening on the top level would reach into the new slab; so is a level height that breaks the limit. Doors allowed on any level. Ghosts and resize handles at that level.
- **Columns** stand on their level's base, tool and drag on that plane; visibility as walls; Down cuts only the active level's columns. The column tool's height follows the active level's height (reset on switching levels or changing that level's height; phase A, `core/levels.ts`); the card can still set another height for the next columns.

### Done for v4

In the browser: a two-storey house with a 2.7 m upper level copied from the ground walls, a straight stair up through a hole in the upper slab, a balcony slab past the walls, a flush flat roof and a 0.3 m gable on the top level, a porch roof on the ground, a window upstairs; the C cycle shows Up, Roof off, Cut and Down acting on the active level; changing the ground height lifts everything above; deleting a level is one undo; a save from v3 of the game loads looking unchanged. Undo, redo and reload restore every one. Typecheck, lint, tests and build pass.

## v5: platforms, voids, tall walls, flush openings (grilled 2026-12-06, Q1–Q13 all yes)

Words: a level's height is its **wall height**; a **floor height** is a platform's height.

- **Q1 Wall height.** The level card's "Height" is labelled "Wall height" (2.4–4.0 m, step 0.1, as v4).
- **Q2, Q9, Q13 Platforms.** `FloorShape` gains `height` 0..1.2 m (step 0.05, default 0) and `sidePaint` (wall palette, default chalk). Height > 0 draws a solid block from the level floor up: top in the floor material, sides in `sidePaint`. The Floor tool's card sets both for new floors; a selected floor's card edits them, one commit per change. Walls, columns and stairs still start at the level floor and pass through platforms. Platforms may overlap (the taller shows) and hide the room floor they cover. Never into the level above.
- **Q3, Q11, Q12 Voids.** `Void { id, levelId, nodes, railing: boolean }` in `doc.voids`, drawn with the Floor tool's new mode `Floor | Void` (same point clicks, closing and snapping as floors). A void cuts its level's slab (union with stair holes and other voids) and removes the automatic room floor it overlaps. Refused on the ground with the toast "Voids cut the floor of an upper level". Upstairs walls over a void are allowed. Selectable (select tool), node drag as floors, Del deletes; its card has the railing switch.
- **Q6 Railings.** With `railing` on (default), every void edge not along a wall of that level gets a railing: 1.0 m tall, slim steel top rail and posts (column steel) with glass panels.
- **Q4, Q8, Q10 Tall walls.** `Wall` gains optional `height` (metres) or `heightTo` (a level id whose top it reaches). Absent = its level's wall height. The selected wall's card: Height in 0.1 m steps from its level's height up to the top of the stack, with snap stops at each level top ("Level 1 top"); a snap stores `heightTo`, so the wall follows that level's height. A plain number stays. Always clamped to the top of the stack; deleting the levels it reached lowers it in the same commit. A tall wall belongs to its own level (edited at its own level's heights; from levels above it answers the select tool only), counts as a wall in the graph and rooms of every level it rises through, is cut like other walls when its level is active in Cut/Down, and shows full height in Up. An upper-level wall on exactly the same line is refused: "A tall wall already stands here".
- **Q5 Openings meet the ceiling.** Per opening: if an upper level's slab covers the wall at the opening's middle, the top limit stays height − 0.3 m (0.1 m visible under the slab). Otherwise (top level, under a void, outside the upper rooms) the opening may reach the underside of what is on top: the wall top under a gable, flat roof or nothing; a terrace's underside (`levelTop + HUNG_ROOF_LIFT − slabThickness`). A tall wall's limits use its own top. An opening already past its limit after a later change is not refused afterwards; it shows red while selected until lowered.
- **Not in v5 (Q7):** steps onto platforms; walls standing on platforms.

### Phase A (orchestrator, done before the builders)

- **Types and save.** `HouseDoc.version: 4`, `voids: Record<Id, Void>`; `Wall.heightTo?` / `Wall.height?`; `FloorShape.height`, `sidePaint`; `SelectionKind` and `ShapeKind` gain `'void'` (generic delete and point delete then work for voids). `parseDoc` reads v1–v4; v1–v3 come back as v4 looking the same (flat chalk-sided floors, no voids, no tall walls).
- **`core/levels.ts`.** `stackTop`, `wallTop(doc, wall)` (metres from the wall's level floor), `wallRisesInto(doc, wall, levelId)`, `wallsOnLevel(doc, levelId)`, `hasLevelAbove`. `deleteLevel` also deletes the level's voids and lowers tall walls in the same commit (a wall reaching the deleted level reaches the one below it; metres are clamped to the new stack; plain again when nothing tall is left); refused with a toast when that would leave an opening past its wall's top. `addLevel` copies walls without their tall fields and is no longer refused for openings. `setLevelHeight` is refused only when an opening would stick out of the top of its wall (`wallTop`, including tall walls that follow that level).
- **Rooms.** `roomsFor`/`useRooms(levelId)` close rooms with `wallsOnLevel`, so a tall wall rising from below counts.
- **`features/floors/slab.ts`.** `slabCovers(doc, levelId, p)`: the level's slab is solid at p (inside a room's slab outline, outside its stair holes and its voids; never on the ground). `pointInPolygon` lives in `core/geometry`.
- **UI.** `useUI.floorMode` (`'floor' | 'void'`), `floorSettings` (`{ height, sidePaint }`, used by the Floor tool for new floors). The Floor tool's card has `Mode: Floor | Void`; in Void mode the floor controller is not mounted. `features/voids` is a stub feature (no tool, empty Layer). The level card says "Wall height". Scene keys feature layers by index (a feature may have no tool).

### Integration rules (orchestrator, after the merges, 2026-12-06)

- **Railings guard a drop.** A railing stands only where no other hole (void, stair hole) starts right past the void edge and floor lies further out (`slabTest`, just past the far face of a wall the void runs along): none between two voids sharing an edge, inside a bigger void, over a stair hole, or past the rooms. The outside of an edge comes from the void's winding.
- **Raising a wall** (`raiseWall` in `walls/graph.ts`) splits it and the walls it meets on the levels it newly rises into, as drawing would; refused for a split inside an opening or a junction under 30°. `deleteLevel` and `setLevelHeight` refuse a change that would raise a tall wall into a wall on its line ("A tall wall would rise into a wall on Level N; delete one first"); walls it only crosses are left unsplit.
- **Slab edges.** Along a tall wall rising through a level, that level's slab stops 2 mm inside the wall's inner face (the wall and its windows stand whole). A void edge along a wall of the level below reaches that wall's far face + 2 mm, so openings along it all get the full wall top. Edges are cut where wall cover starts or stops (a wall split mid-edge still counts; a part past the wall's end is not pushed). Where two edges moved by different amounts meet at under 45°, the corner is a square step, never a far mitre.
- **Red openings** may be edited in place (card or resize: the new span holds the old one or lies within it) as long as their top does not rise; moving one is still refused until it fits. The toast names the real limit.
- **Wall runs.** The card's height goes with the wall's run (`wallRun`): pieces of one line or circle with the same tall fields, joined where a wall of a level above ends and no other wall of their level does. Walls drawn end to end with nothing above the joint stay apart.
- **Select across levels** (user's call, 2026-12-06): levels set the camera, what shows and where new things are built; they do not limit selection. Under the select tool every shown object (any level not above the active one) takes clicks, nearest first, and its card, handles and drags work at its own level's heights; the selection stays put, and the active level does not change. Every building tool (wall, room, opening, floor/void, roof, paint, column, stair) still sees only the active level. Switching levels still clears the selection.
- **Fix:** a raycast switched off for a lower level is switched back on with `Mesh.prototype.raycast`, never `undefined` (R3F ignores an undefined prop, which left roofs and windows unclickable after a level round trip).
- Tests: `floors/slabEdges.test.ts`, `voids/railing.test.ts`, `walls/wallHeight.test.ts`, `core/levels.test.ts`, `openings/edit.test.ts`.

## v6: finishes and colours for everything, slab on the walls, bulldoze (grilled 2026-12-06, Q1–Q18 all yes, Q6 = cards only)

- **Q1 What takes a finish.** Wall sides (+ lower band), drawn floors, platform tops and sides, room floors and ceilings (automatic floors; the ceiling colour also paints the slab edge), roof slopes and roof ends/fascia, door leaves, door and window frames, columns, stairs, railings (posts and rail). Glass stays clear; handles stay brass.
- **Q2, Q12 Colour.** A curated palette of 16 named colours, then "Custom…" (a colour picker, any hex); the house keeps its last 8 custom colours (`doc.customColors`) as extra chips. Palette: Chalk, Linen, Sand, Ochre, Terracotta, Clay, Rose, Olive, Sage, Forest, Teal, Sky, Stone, Slate, Charcoal, Ink (today's six keep their names and values; the values of the new ten are shown to the user before the build uses them).
- **Q3 Finish = kind + colour.** `Finish { kind, color }`, `color` a palette name or `#rrggbb`. Textured kinds show their pattern tinted by the colour. Kinds per object: walls plaster, brick, wood cladding, stone, concrete; floors oak, tile, stone, concrete, carpet, herringbone; roof slopes shingle, standing-seam metal, clay tile (flat roofs also membrane); roof ends as walls; frames, doors, columns, railings painted, wood, metal; stairs wood, concrete, metal.
- **Q4, Q14 Lower band.** Each wall side may have a lower band `{ height, finish }`: 0.3–2.0 m, step 0.1, default 1.0; openings cut through it; measured from the wall's own floor (tall walls too).
- **Q5, Q13 Rooms.** Automatic floors stay derived. A room finish `{ id, levelId, at: Vec2, floor: Finish, ceiling: Finish }` in `doc.rooms` applies to whichever room of that level contains `at`; dropped silently when no room does. Clicking an automatic floor with the select tool selects the room (`SelectionKind 'room'`, created on first edit, pinned at the clicked point); drawn floors above it are nearer and win.
- **Q6, Q11 Cards only.** The selected object's card holds its finish controls: a part switch when it has several (Wall: Side A, Side B, Lower band; Roof: Slopes, Ends; Door: Door, Frame; Window: Frame; Platform: Top, Sides; Room: Floor, Ceiling), then a Finish row of small textured tiles, then a Colour row (16 chips, recent customs, "Custom…").
- **Q10 Paint tool** stays, for wall sides only, with the new finishes and palette. No eyedropper (Q7 dropped with the brush).
- **Q8 Textures** are drawn in code at miniature scale (as shingles and floors are now); no image assets.
- **Q15 Undo.** Each finish or colour change is one commit for one object and part.
- **Q16 Bulldoze.** A bulldozer button in the top bar beside export/import. Confirm: "Clear the lot? Everything on every level goes. Undo brings it back." Leaves an empty lot with only the ground at 3 m, one commit; the camera stays.
- **Q17 The slab sits on the walls.** An upper level's slab (0.2 m) rests on the wall tops of the level below: floor to floor = wall height + `SLAB_THICKNESS`. Every opening may reach its wall top (the ceiling); the − 0.3 m rule and the terrace-underside rule go. Red openings stay only for an edit that lowers a wall under an opening. A flat roof under another level sits on the wall tops like a slab. A stair climbs wall height + slab. Tall walls rise through; the slab still stops at their inner face. `heightTo` reaches that level's wall top.
- **Q18 Roof thickness grows up.** Every roof's underside stays on its base (wall top, or slab top for a terrace); slider and handles thicken upward.
- **Q9 Old saves.** `HouseDoc.version: 5`; v1–v4 load looking the same: colour names map one to one, fixed looks become default finishes (oak stairs, steel columns and railings, cream frames, wood doors, shingle slopes, chalk ends, oak room floors, chalk ceilings). Deliberate exceptions: upper levels rise by 0.2 m per slab below them (Q17), and roofs sit with their underside on their base (Q18).
### Integration rules (orchestrator, after the merges, 2026-12-06)

- **Room outline** is drawn inset half a wall + 2 cm from the room's centre-line polygon (`rooms/outline.ts insetRing`), pop colour over a pale halo, so it is visible on any floor.
- **Roof style change** (`roofs/edit.ts restyled`): finishes still at the old style's defaults take the new style's; chosen finishes stay; membrane becomes shingle (same colour) on a pitched roof.
- **v5 looks kept:** floor patterns are stored under `FLOOR_HEADROOM` (1.3) and the material colour raised to match, so board and glaze highlights survive; window and door metal keeps 0.4 roughness / 0.6 metalness (columns, railings, stairs 0.45 / 0.1).
- **Nested rooms:** an inner room's ceiling hangs below the outer one's by its nest rank, mirroring the floors.
- **Slab under a lone wall** (user report, 2026-12-06): every wall above the ground stands on a chalk strip the slab's thickness deep, cut at its ends like the wall's lowest band, so a wall with no room around it does not float 0.2 m over the wall below. Under a room's slab the strip lies inside it, unseen. Part of the wall: it picks and glows with it. Test: `walls/slabUnderWall.test.tsx`.
- **Known, not fixed (nits):** a flat roof's patterned edge stretches on diagonal edges; round wood columns have their grain running round; curved walls stretch the pattern about 3% per face.

## v7: arrows on everything, per-side roofs, curved glass, camera keys (grilled 2026-12-07, Q1–Q6, Q8–Q21 yes; Q4 reversed by Q13; Q7 dropped)

- **Q1, Q6 Arrows.** Selecting an object shows small 3D arrows on it, one per size it has. An arrow is a shaft and cone in `COLOR_POP`, drawn over everything (`depthTest` off, `renderOrder` 10), kept a constant size on screen (about 28 px long), lighter while hovered or held, shown only on the selected object (and only under the select tool). Dragging moves the value along the arrow's line (the pointer ray's closest point on that line); a label beside the arrow shows the value while held. One commit on release; Escape, losing the pointer, or deselecting cancels with no commit. Shared component: `scene/ArrowHandle.tsx`.
- **Q5 Snapping.** Lengths snap to 0.05 m, pitch to 1°; Shift held drags freely (lengths to 0.01 m, pitch 0.1° on screen, stored as dragged). Each value is clamped to its range. A value the object's own rules refuse (a wall lower than an opening on it, an opening past its wall top, a stair that no longer fits) stops at the last allowed value (a fast pointer that jumps past it walks back to it a step at a time, so the drag ends at the limit, not short of it), and the rule's existing toast shows once per drag.
- **Q2, Q14, Q15, Q17 What has arrows.**
  - Roof: one outward arrow per edge on that edge's eave line at its middle (that edge's overhang, 0–1 m, to 2 since v56 rule 17); gable: one pitch arrow per slope, on the slope halfway up, pointing up the slope; cone: one pitch arrow at the apex; every roof: a base-height arrow pointing down under the roof's centre (`baseOffset`, −1..1); flat: a thickness arrow pointing up on top (0.1–0.5). Corner nodes (move, right-click delete) and the edge-middle bend spheres stay; the single eave handle and the single ridge handle go.
  - Wall: an up arrow on its top a quarter of the way along (the bend handle has the middle) (height, through `setWallHeight` and its run, `heightRange`).
  - Door or window: an up arrow at the head's middle (head height) and, for glass and holes, a down arrow at the sill's middle (sill); the existing side handles stay and stay one-sided.
  - Drawn floor (platform): an up arrow at its top's centre (height, 0–`PLATFORM_HEIGHT_MAX`).
  - Column: an up arrow on top (height) and a sideways arrow on its side (width, symmetric: a column is round or square).
  - Stair: an arrow on each side, pointing out. Pulling one side widens the stair on that side only; the other side stays where it is (the stair's `at` moves by half the change). `STAIR_WIDTH_MIN..MAX`, and the stair's own placement rules.
  - Level: while the level card is open, an up arrow at the active level's wall tops, over the centre of its walls (the lot centre when it has none): level height, `LEVEL_HEIGHT_MIN..MAX`, through `setLevelHeight`.
- **Q3 Cards.** No sliders anywhere. Every value on a card is a `NumberField` (`hud/controls.tsx`): − | value | +, the value a text box you can click and type in. Enter or leaving the box commits (clamped to the range, rounded to the field's step; anything that is not a number puts the old value back); Escape puts the old value back and does nothing else (the card stays open). The roof card's Overhang field is the selected edge's (the edge whose arrow was last used; edge 0 until then, and again after the roof gains or loses a point); a gable's card shows Pitch A and Pitch B.
- **Q13, Q16 Overhang per edge.** `RoofShape.overhangs: number[]`, one per edge like `bulges` (the single `overhang` goes). An edge's arrow changes that edge only. Splitting an edge by adding a point gives both pieces its overhang; removing a point joins two edges and the joined edge keeps the earlier one's. Where two edges with different overhangs meet, the eave corner is where the two pushed-out edges cross; at a corner shallower than 45° between edges pushed by different amounts, a square step instead (the slab's `grow` rule in `floors/slab.ts`). The crossing is also bevelled when it would reach more than twice the larger overhang from the corner, and folded back (for `outerBoundary` to remove) when it would use up more than half a short side, such as the first chord of a curved edge. A cone keeps one overhang: its arrows all move every edge together (it is round). A flat roof measures each edge's overhang from what holds that edge up (`roofs/edgeSupports.ts`, user's call 2026-12-07): any wall of its level along the edge (more than its own thickness), its outer face (user's call 2026-12-13, was: half the edge); else columns on the edge, the widest one's face; else the drawn line. A curved edge takes the face on its outward side. A terrace edge with a wall of the level above standing on it (half the edge or more) stops at the drawn line, inside that wall, so it never shows in the room behind. Gables and cones keep the wall face.
- **Q15 Pitch per side.** A gable has `pitchDeg` (slope A, the side `-across` of the ridge in `gableFrame`) and `pitchDegB` (slope B). Both eaves stay on the roof's base; the ridge sits where the two slopes meet, so it slides toward the steeper side. Both slopes clear the walls as `gableLift` does now, each with its own pitch. A cone has one pitch.
- **Q8–Q12 Curved glass.** On a curved wall a glass opening (classic or modern) follows the arc: the wall pieces above and below it are arc bands, and its frame, glass and ledge (classic) are bent along the arc. `flatOpeningFits` no longer applies to glass; doors, double doors and bare holes keep it. The glass is one smooth bent pane; upright bars split it at `panes.across` equal arc lengths, crossbars at `panes.down` as now. It may span the whole wall less `OPENING_END_MARGIN` at each end and rise to the wall top. New preset `glassWall`: modern glass, sill 0, height = the wall's top (clamped to its wall when placed), width 3 m, 3 panes across, 1 down. The wall stays a wall: slab, roof and rooms see it as today.
- **Q18 Grid.** The grid (and the half-metre grid of the floor and roof tools) lies on the active level's floor and glides there with the camera's level follow.
- **Q19–Q21 Camera keys.** Holding E raises and Q lowers the camera and its orbit centre together (3 m/s): the orbit centre sits at the active level's floor + an offset, and stays between the ground (0 m) and 3 m above the top level's wall top; changing level puts the offset back to 0. Holding W/A/S/D slides camera and orbit centre across the ground relative to the view (W away from the viewer along the ground, A left), 6 m/s, Shift ×2.5; the orbit centre stays on the lot. Keys typed into a field never move the camera; a window blur releases every held key. Drawing and dragging keep working while moving.
- **Save format.** `HouseDoc.version: 6`. v1–v5 load looking the same: every edge's overhang is the roof's old `overhang`, and `pitchDegB = pitchDeg`. A v1 save may hold only v1's four opening kinds (not `glassWall`).
- **Right when.** Every value above changes by dragging its arrow, and no card has a slider. Pulling a roof's right eave extends that edge only. Steepening one gable slope slides the ridge and leaves the other slope's pitch. Pulling a stair's left side widens it to the left only. On a 6 m wall bent to a half circle, a Glass wall stretches to the full width, smooth and bent with upright bars, slab and roof above still on it. On Level 1 the grid lies at Level 1's floor (3.2 m by default) and returns to the ground on G. E raises the view, a level change re-centres it; W moves forward and stops at the lot edge; "w" typed in a field moves nothing. A v6 save loads unchanged. Tests, typecheck, lint, build green.
- **Roof case 3 (R3).** A roof point placed in a straight wall's body catches that wall's centre line along its whole run, never its inner face: the face lies half a thickness off the line and would leave the edge without its wall support (`roofs/edgeSupports.ts`). A straight wall's outer face is offered only where the wall has an outside (`outsideSide`, `walls/thickness.ts`) and the pointer is beyond that face, so a porch roof can still catch it from outside (cottage roof-16 sits at z 3.075). A wall with no outside offers no face. Ctrl still turns snapping off. Curved walls, ends, midpoints, corners, columns and the grid are unchanged; floors and voids keep their faces.

## v8: groups, gizmo, clipboard, brush, reference houses (grilled 2026-12-08, Q1–Q28 all yes)

Words: the **group** is everything selected; a **part** is one paintable face set of an object (v6 Q6: Wall Side A, Side B, lower band of each side; Roof Slopes, Ends; Door Door, Frame; Window Frame; Platform Top, Sides; Room Floor, Ceiling; Column; Stair; Railing).

- **Q2, Q20 Reference houses (first, before any v8 code).** Four houses as save files: `reference/glass-box.json`, `reference/cottage.json` (gable, porch roof on columns, stair to an upper level), `reference/split-level.json` (platform plus a void with railing), committed; and the user's house in `reference/local/` (git-ignored, never committed or pushed). The dev server opens one with `?ref=<name>&view=<n>`: the house is loaded into memory only (never written to localStorage, never committed to history), the HUD is hidden, and the camera goes to view n: 0–3 outside from the four sides, 4 inside (eye height, the first room), 5 top down. Before every merge the orchestrator renders every house and view on main and on the branch and compares the pictures side by side.
- **Q11, Q12 Selecting.** `useUI.selected: Selection[]` (all of the group); `useUI.selection` stays and equals `selected[0]` when exactly one object is selected, else `null`, so every v1–v7 card keeps working. Under the select tool: click selects one object (as now); Shift-click adds or removes one object of any shown level; left-drag on empty space draws a screen box (the camera uses middle and right buttons) and selects every object of the active level that lies wholly inside it: walls by both ends, floors, voids and roofs by all nodes, columns and stairs by their footprint corners, openings with their wall, room finishes whose point lies inside; Shift-drag adds to the group. Ctrl+A selects every object on every level. Escape or a click on empty space clears the group. Switching tool or level clears it (as now).
- **Q21–Q23 Highlights.** The `Edges` selection lines go. `postprocessing`'s outline effect draws a glow: selected objects strong in `COLOR_POP`, the hovered object soft and lighter; hidden parts of an outline show faintly through what is in front. Hover glow shows under the select tool and the brush only. Every object in the group glows.
- **Q13, Q15 Gizmo.** With a group (one object or more) selected, dragging any selected object slides the whole group on its level's plane (a ghost follows; one commit on release, `"Move N objects"`; Escape cancels). A flat ring in the arrow style (`COLOR_POP`, constant screen size, drawn over everything) lies around the group's footprint at its lowest level's floor; dragging it turns the group about the footprint's centre in 15° steps, Shift free (0.1°). A group holding a stair or a square column turns in 90° steps only, with the toast "Stairs and square columns turn in quarter turns" once per drag. No vertical move, no scale. Single objects keep their own handles and arrows; the gizmo is the only way to turn anything but a stair.
- **Q10, Q25 Placing a group (core rule for move, rotate, mirror, paste, duplicate).** A placed group is removed from its old place and inserted at the new one as if drawn there, all in one commit: walls go through `insertWalls` (they join every wall they touch or cross on their level, splitting it); walls left behind are healed where a joint is no longer a junction (two collinear or co-circular pieces with the same tall fields, finishes and lower bands merge, their openings re-pointed and re-offset); openings travel with their wall (same offset from the same physical end); floors, voids, roofs, room finish points, columns and stairs move by their points. All or nothing: if any wall, opening, stair or other part would be refused by today's rules (lot edge, crossing an opening, junction under 30°, stair over a wall, a tall wall already standing there), the ghost is red, nothing changes, and the toast gives the first reason.
- **Q14 Mirror.** The group card has "Mirror ←→" (across the line through the footprint's centre along z) and "Mirror ↑↓" (along x). Mirrored walls are stored reversed (b, a) so each physical side keeps its finish; their openings sit at the mirrored offsets and doors swing to the mirrored side; each gable slope keeps its pitch on its mirrored side; stair `dir` maps 0↔2 (←→) or 1↔3 (↑↓); per-edge roof overhangs and bulges follow their edges. Mirroring twice gives back the same document.
- **Q18 Group card.** With 2+ objects: "N selected", then Duplicate, Rotate 90°, Mirror ←→, Mirror ↑↓, Delete. Del deletes the group, one commit (`"Delete N objects"`). One selected object shows its own card as now.
- **Q5, Q16, Q17, Q24, Q26 Clipboard.** Ctrl+C writes the group to the system clipboard as JSON text `{ "houseBuilderClip": 1, "docVersion": 6, ... }` holding the objects, the levels they use (by id and height) and the custom colours they use. Ctrl+X copies then deletes. Ctrl+V reads the clipboard, checks it like a save (`parseDoc` rules; anything else is ignored with the toast "Nothing to paste") and shows the group as a ghost on the active level following the pointer, keeping its layout; the pasted group's lowest level lands on the active level and the rest stack above (refused with a toast if the stack lacks the levels). A click places it (placing rule above), Escape cancels. Ctrl+D duplicates the group the same way without the clipboard. Every pasted object gets a new id. A tall wall whose `heightTo` level is missing keeps its height in metres. Custom colours join `doc.customColors`. A lone opening pastes like the opening tool, onto the wall under the pointer; in a group, openings whose wall is not in the group are left out, with the toast "N doors and windows left out: their walls weren't selected".
- **Q19 Adding a point.** Under the select tool, double-clicking the edge of a selected floor, void or roof adds a node at the clicked point (on a curved edge, both new arcs keep the circle: their bulges are recomputed so the outline is unchanged), and the new node is held for dragging until release; one commit `"Add point"`. The new edge pieces both keep the edge's overhang (roofs, as v7). Double-clicking a wall splits it at that point (snapped to 0.05 m from either end; refused inside an opening with the existing toast); both pieces keep its finishes, bands and tall fields.
- **Q6–Q8 Brush.** The Paint tool (key 7) becomes the brush for every part. Its card: a part-independent Finish row (every finish kind from v6, grouped), a Colour row (palette, recent customs, Custom…), and a "Colour only" switch. Hovering shows the soft glow on the object, a see-through `COLOR_POP` fill over exactly the part under the pointer, and a label by the pointer naming it ("Wall · Side B", "Door · Frame", "Room · Ceiling"). Click paints that part; press and drag paints every part the pointer passes over, one commit per stroke (`"Paint N parts"`). A finish kind the part cannot take paints its colour only and keeps its kind; with "Colour only" on, every part keeps its kind. Alt-click (or Alt held while hovering, same fill and label) loads that part's finish and colour into the brush. Objects of levels below the active one take the brush as they take the select tool. Picking a part is by raycast: every paintable mesh carries `userData.part = { selection, part }`.
- **Calls made while writing the spec** (told to the user 2026-12-08): box selection takes objects wholly inside; square columns turn in quarter turns like stairs; Ctrl+X cuts; a pasted multi-level group needs the levels above the active one; Alt held with the brush previews the pick-up.
- **Rules settled in phase A** (orchestrator, 2026-12-08):
  - A placed wall that would share any stretch with another wall (not just cross it) is refused: "A wall already stands here". Drawing would merge the stretch; a moved group must stay whole.
  - Healing joins two walls only at a point where a removed group wall used to end, only when exactly those two walls (of any level) end there, they continue one line or circle, and they have the same finishes, bands and height fields. Walls drawn end to end elsewhere stay apart (v5).
  - Dragging a single selected opening, column or stair keeps its v1–v7 drag; walls, floors, voids, roofs and any group of 2+ slide with the gizmo.
  - Mirroring keeps a door's leaves on the same face; a single door's handle is not mirrored to the other edge (that needs a hand field: a save-format change, left for later).
  - Reference mode exists only in dev builds (`import.meta.env.DEV`); it never starts persistence, hides the HUD and the grid, shows the top level as active, and turns focus blur off. Renders live in `reference/renders/<version>/` (git-ignored); v7's are the baseline.
- **Phase A interfaces (on main before the builders):**
  - `useUI.selected` / `setSelected`, kept in step with `selection` both ways; `deleteSelection` deletes a group in one commit.
  - `core/pick.ts`: every object's root carries `userData.pick` (`pickData({ selection })`, rooms `pickData({ room: { levelId } })`); `pickOf(object)` walks up to the tag; parts are tagged on inner meshes with `pickData({ part })` (`PartName`); `sameSelection(doc, p, q)` compares rooms by their room.
  - `core/group.ts`: `extractGroup(doc, selected) → { clip, leftOut }`, `insertClip(doc, clip, placement, { replace?, freshIds?, levels? }) → { doc, selected } | { error }`, `placePoint`, `QUARTER_ONLY`. `features/walls/place.ts`: `placeWall`, `healJoints`, `reversedWall`.
  - `core/groupActions.ts`: `commitClip`, `selectedClip`, `moveGroup`, `rotateGroup`, `mirrorGroup`, `clipCentre`, `clipPoints`, and the placing store (`usePlacing`, `startPlacing`, `cancelPlacing`) that paste and duplicate fill and the clipboard feature places.
  - `scene/GroupGhost.tsx`: `<GroupGhost clip placement levels? invalid />`.
- **Rules settled at integration** (orchestrator, 2026-12-08):
  - Both outlines use screen blending (selected strength 8, hover 5). Alpha blending scales the soft edge's colour and alpha alike, and in the browser it drew no visible line at all. Checked on grass and on pale plaster.
  - Ctrl+X deletes only what went onto the clipboard: a door or window left out (its wall not selected) stays where it is.
  - Ctrl+D with nothing selected, and Ctrl+A on an empty lot, are left to the browser.
  - A pasted lone door or window is refused when no wall could take its size (the `sizeProblem` rules). Pasted groups are checked as a save is (numbers only); absurd sizes in a pasted group are open, as they are for a hand-edited save.
  - Clipboard wall heights are keyed without a prototype, so any id is a plain key.
  - **Deviation from Q19:** the new point is not held for dragging after the double-click (the browser fires `dblclick` after the release). It is an ordinary node handle, draggable at once with a fresh press.
- **Save format.** Unchanged (`HouseDoc.version: 6`); v8 adds no stored fields.
- **Not in v8:** scale; typed sizes, measure tool, snapping to other objects, hide and lock (v9); the connected-house rules including stairs against walls (v9); placeable railings with types (v10); moving between levels; free stair and column angles.
- **Right when.** Box-select a wing (walls, roof, floor, a door), drag it 2 m, turn it 90°, mirror it: it stays whole, joins the walls it lands on, and one undo per step puts it back. A move that would cut through a window shows red and changes nothing. Ctrl+C on a room, Ctrl+V in another browser profile places a copy. One brush stroke across three wall sides paints exactly those three, each shown with its fill and label before the click; Alt-click picks up a brick wall's finish. Double-clicking a roof edge adds a draggable point. The four reference houses render the same as on v7 from every view; the user's v7 save loads unchanged. Tests, typecheck, lint and build green.

## v8.1: polish from the user's feedback (grilled 2026-12-08, Q1–Q6, Q9–Q11 yes; Q7, Q8 postponed)

- **Q1 Blur.** `focusBlur` starts `false` on every visit. New `useUI.blurStrength` (the DepthOfField `bokehScale`), default 3.5, range 0.5–7, step 0.5. The blur button on the top bar opens a small popover with an on/off switch and a "Strength" slider; moving the slider while blur is off switches it on. B toggles on/off and keeps the strength. Nothing is stored between visits. Changing the strength must not rebuild the composer (set the prop; only the on/off toggle re-keys it, as today).
- **Q2 Add level.** The "+" on the level picker adds an empty level at once (no Add card). `addLevel()` takes no argument; the copy-walls branch, its card and its tests go. The commit stays "Add level"; the MAX_LEVELS toast stays.
- **Q3 Grid.** New `useUI.gridShown`, default `true`, not stored. A grid button on the top bar (next to blur) and the G key toggle it (G is free; Ctrl/Cmd+G and Alt+G are left alone; a key typed into a field does nothing). Hiding the grid only hides the drawing: every snap stays.
- **Q4 Curves.** `features/walls/arc.ts`: `SAMPLE_LENGTH` 0.25 → 0.1, `SAMPLE_SWEEP` 7.5° → 3°. Every curve that samples through `sampleCount`/`polyline` follows (walls, roofs, glass, floors). Kept only if the user's house still runs smoothly: the orchestrator measures frame time in the browser before and after; if it worsens by more than 20%, settle on 0.15 m / 4.5°. Tests that pinned segment counts are updated to the new numbers, not loosened.
- **Q5, Q11 Slab edge.** `Level.slabEdge?: WallFinish`, optional (save stays version 6; `parseDoc` reads and checks it as a wall finish; absent means unset; old saves load unchanged). It applies to the slab a level stands on, so the ground level never has one. Unset: the edge wears the ceiling finish of the room below, as today. Set: every slab edge of that level wears it. The brush paints it: the slab mesh's edge is tagged as part `slabEdge` of the level, labelled "Level N · Slab edge" (N as on the level picker), one commit per stroke as other parts, Alt-click picks it up. The level card gets a "Slab edge" finish row (with a way back to "Same as ceiling below", which removes the field) for levels above the ground. Per wall slab edges are for later (the user expects them; this is the proof of concept).
- **Q6, Q9, Q10 View mode.** New `useUI.viewing: { slice: Id; roofs: boolean } | null`.
  - V or a "View" button on the top bar enters it. On entering: the slice is the top level, roofs shown; the current tool, active level, cutaway mode and selection are remembered and the selection is cleared.
  - Shown: every level up to and including the slice, each drawn as a level below the active one is drawn today (whole, nothing cut), with the slice level whole too. Levels above the slice are hidden. Roofs follow `roofs` (hidden like "Roof off"). No grid, no handles, arrows, rings, outlines, hover glow, ghosts or labels.
  - On screen: the top bar only with View (leave), roofs on/off and blur; undo, redo, cutaway, top-down, import/export and bulldoze are hidden. The level picker becomes the slice picker (same look, picks the slice; no add/delete/height). The tool bar and every card are hidden.
  - Nothing can be edited: object picking, box select, gizmo, double-click, the brush and every editing key (Delete, Ctrl+Z/Y, Ctrl+C/X/V/D/A, R, Enter) do nothing. The camera works as always (orbit, zoom, Q/E, WASD, T top-down).
  - V, Escape, or a tool key 1–9 leaves: tool, active level, cutaway and selection come back as they were (a tool key then switches to that tool). The slice does not change the active level.
  - Reference mode never enters view mode.
- **Settled at integration (v8.1).**
  - View mode has no grid button and G does nothing there: "No grid" under Shown wins over the top-bar bullet, which listed grid.
  - The slice moves the active level while viewing, so the camera glides to the slice's floor; leaving puts the remembered active level back. (Deviation from "the slice does not change the active level", which holds for editing: it is restored exactly.)
  - `commit()` refuses while viewing. That is the one guard that keeps a drag released after V (floor points, voids, anything with a window pointerup) and a paste the browser answers late from editing the house. Leaving view mode cancels any placing.
  - Entering view mode drops toasts with a button (undo a deleted level); they do not come back.
  - Unset slab edges with no room below keep chalk (`DEFAULT_ROOM.ceiling` is `DEFAULT_FINISH.wall()`).
- **Not in v8.1:** painting ceilings and the faint line where walls meet in a T (postponed, see ROADMAP); slab edges per wall; a plan-style cut in view mode; anything stored between visits.
- **Right when.** Blur starts off and the slider changes it smoothly. "+" adds an empty level. G hides the grid and walls still snap. Curved walls look round and the user's house runs as smoothly as before. One brush click colours a level's whole slab edge and undo puts it back; the level card shows and resets it. In View mode the cottage shows both levels at once; slicing at the ground hides level 1; roofs off shows inside; nothing reacts to clicks but the camera; Escape brings editing back exactly as it was. The user's house and the reference houses load and render unchanged. Tests, typecheck, lint and build green.

## v9: build mode and edit mode (grilled 2026-12-09, Q1–Q16 yes)

The user found the selected object too busy (points, outlines, the turning ring all at once) and pointed at a life-sim roof tool as the feel to aim for: a few handles, one job each. The handles and their shapes are our own. v10 is free shapes, cut, knife and push in/out (starts with a library spike); the connected house (the flush fixes, now including drawn ground floors meeting the wall face) comes after.

Words: **build mode** is the select tool as it normally is; **edit mode** is the precise layer, switched on over the select tool.

- **Q2, Q14 Edit mode.** New `useUI.editing: boolean` (not stored, not in history). Tab toggles it under the select tool (ignored in a text field, in view mode and while placing; the browser's own Tab is kept from the canvas only), and an "Edit" button on the top bar (lit in pop while on). Tab or Escape leaves it; the selection stays. Picking a building tool (2–9) leaves it. The hint card reads "Edit mode · Tab to leave". Edit mode draws handles only for what is selected; with nothing selected it shows nothing extra.
- **Q3 Look.** The selected glow becomes a thin white edge (the outline effect's visible colour white, strength low enough to read as a line); hover stays a soft glow. Every handle is white (`HANDLE_COLOR`, about `#fbf7ee`) with a soft dark rim or shadow so it reads on pale plaster and grass, and turns `COLOR_POP` while hovered or held. Pop stays for the active tool, buttons and the box select.
- **Q4 Build-mode handles** (select tool, not editing, exactly one object selected):
  - **Roof (flat, gable):** a *side arrow* per edge, a *top arrow*, an *overhang wedge* per edge (Q11). No base-height arrow (the card keeps Base height until the connected house sets it). No points, no bend spheres.
  - **Cone (Q10):** one *radius arrow* (pulls the whole circle: every node moves out from the centre, bulges scale with it), the top arrow (pitch), one wedge (the one overhang all round).
  - **Drawn floor, platform, void:** a side arrow per edge; a platform keeps its height arrow.
  - **Column:** height and width arrows (as v7). **Stair:** side arrows (as v7). **Door, window:** side handles and head/sill arrows (as v7). **Level card:** level height arrow (as v7). All restyled white.
  - **Wall:** the height arrow only. The bend sphere moves to edit mode.
  - Two or more selected: white edges only, no handles (Q9); dragging any of them moves the group (as v8).
- **Q5 Side arrow.** Sits on the drawn outline at the edge's middle (roofs at their base height, floors and voids at their top), pointing out. Dragging moves that edge parallel to itself by the pull, snapped to 0.05 m (Shift free, 0.01). The edge's two end nodes move to where the moved edge's line meets each neighbouring edge's line (the neighbours stretch or shrink along themselves); a curved edge keeps its bulge, and a curved neighbour keeps its bulge clamped to ±chord/2. If a neighbour is parallel to the moved edge (no meeting point), its shared node moves straight out with the edge. The pull stops at the last valid outline: not crossing itself, every node on the lot, no edge shorter than 0.1 m, a gable still a rectangle (automatic: its neighbours are at right angles), a void or floor still passing its v5 rules. One commit `"Resize roof"` / `"Resize floor"` / `"Resize void"`. Escape cancels. Per-edge overhangs and bulges stay with their edges.
- **Q6 Top arrow.** Over the roof's centre, pointing up. Gable: both slopes change by the same number of degrees (30°/40° → 35°/45°), each clamped to 15–60° and the drag stops when either would leave the range; the card still shows Pitch A and Pitch B. Flat: thickness (0.1–0.5). Cone: pitch. One commit `"Change roof pitch"` / `"Change roof thickness"`.
- **Q11 Wedge.** A small white wedge (our own shape) on the eave line, a quarter of the way along its edge from the edge's first node, pointing out; dragging changes that edge's overhang (0–1 m, to 2 since v56 rule 17, as the v7 overhang arrow, which it replaces). On an edge shorter than 1 m the wedge is left out (overhang stays on the card).
- **Q7, Q12, Q13 Edit-mode handles** (select tool, editing, the selection only):
  - Floors, voids, roofs: corner points (drag, right-click delete, as now), edge bend spheres (not on gables), double-click an edge to add a point.
  - Walls: the bend sphere; double-click to split (moved here from build mode); a **junction dot** at each end of every selected wall.
  - **Junction drag (new, Q12).** Dragging a junction dot moves that point: every wall of that level ending there (selected or not) moves that end with it, keeping its bulge (clamped to ±new chord/2), and the walls land under the v8 placing rules (`insertWalls` joins and splits what they now touch; walls left behind heal). Snapped to the wall grid (Shift: nearest grid point at any angle, as drawing). Openings keep their offset from the wall end that did not move; an opening that no longer fits makes the drag red. Refused (red ghost, toast with the first reason, nothing committed) for: off the lot, a junction under 30°, a split inside an opening, a wall shorter than 0.1 m, a wall over another wall. One commit `"Move wall point"`. Tall walls rising through levels keep their height fields; their rising pieces move with them. Escape cancels.
  - **Rotation ring** (v8's turning ring, 15° steps, Shift free, quarter turns for stairs and square columns) for one object or a group, in edit mode only.
  - Size arrows are build mode only.
- **Q8 Card row.** Every selected object's card and the group card start with one row: Rotate left (↺), Rotate right (↻), Duplicate, Delete. Rotate turns the selection 90° about its footprint's centre through `rotateGroup` (one commit), refused with the placing rules' toast. Duplicate is Ctrl+D's (a ghost to place). Delete is Del's. Under the select tool R turns right and Shift+R left (the door/window tool keeps R for flip, the stair tool its own R). The group card keeps "N selected" and both Mirror buttons below the row.
- **Q15, Q16 Grid size.** `useUI.gridSizes: { wall: 0.25 | 0.5 | 1; shape: 0.1 | 0.25 | 0.5 }`, default `{ wall: 1, shape: 0.5 }`, not stored. The grid button gets a popover (like blur's): Show grid, Walls 0.25 / 0.5 / 1 m, Points 0.1 / 0.25 / 0.5 m. Every snap that used `WALL_GRID_STEP` (wall and room tools, junction drag) and `SHAPE_GRID_STEP` (floor, void, roof points, columns, stair foot) reads these instead. The grid lines follow the wall size; the finer lines of the floor and roof tools follow the point size (drawn only when it is finer than the wall size).
### Integration rules (orchestrator, after the merges, 2026-12-09)

- **Wedge** at 15% along its edge (not a quarter), drawn at 0.7 of its old size, left out on edges shorter than 1.5 m, so it stays clear of the side arrow.
- **Gap.** Side arrows, wedges, the top arrow, the cone's radius arrow and floor and void side arrows start 14 px clear of their object (`ArrowHandle`'s `gapPx`); the grab area moves with them.
- **Junction dots** show for selected walls on the active level only.
- **Rotate** (card ↺ ↻, R, Shift+R) turns stairs about their footprint's middle (the stair's own rotate handle is gone). A door, window or room alone cannot turn: the buttons are off.
- **Tab** toggles edit mode only when focus is on the page, the canvas, a wrapper or the Edit button; elsewhere the browser keeps its Tab.
- **Drags** abandon their release when the house changed since the press (undo or another commit in between).
- **Healing** joins two arcs only while the joined arc stays within a half circle.
- The roof card's hint follows the mode: arrows in build mode, dots in edit mode.
- **Save format.** Unchanged (`HouseDoc.version: 6`); v9 adds no stored fields.
- **Not in v9:** free shapes, cut, knife, push in/out (v10); flush fixes and window depth (connected house); a curved roof surface; dragging a wall's length in build mode; arrows in edit mode; painting ceilings; the T-junction line.
- **Right when.** On the cottage, the selected gable shows a white edge, four side arrows, one top arrow and wedges, nothing else. Pulling the porch roof's front side makes it deeper and its neighbours follow; the top arrow steepens both gable slopes by the same amount; one wedge changes one eave. A drawn floor's side arrow widens it. ↻ on the card turns the roof 90°, Duplicate places a copy, R turns the selection. Tab shows points, bend spheres and the ring; dragging the cottage's corner junction moves both walls and they stay joined, and a drag onto a window turns red and changes nothing. With Walls 0.5 m a wall ends on a half metre. Old saves and the reference houses render unchanged (handles never show in reference mode). Tests, typecheck, lint and build green.

## v10: free shapes, cut, knife, push (grilled 2026-12-09, Q1–Q24 yes)

One idea under all of it: a **shape** is a solid that either adds material (`solid`) or carves it away (`cut`). The knife is a quick way to make a shape (a prism drawn on a wall face); push sets its depth (in = cut, out = solid). Cuts are non-destructive: stored, and re-applied whenever anything they touch changes. Library: `manifold-3d` (spike 2026-12-09, `csg-spike/REPORT.md`), loaded lazily the first time a cut exists.

### Data (save format v7)

```ts
export type FreeShapeKind = 'box' | 'cylinder' | 'wedge' | 'cone' | 'sphere' | 'prism'
export type ShapeMode = 'solid' | 'cut'
export interface ShapeSize { x: number; y: number; z: number }      // metres, each 0.05..24
export interface ShapeTurn { yaw: number; pitch: number; roll: number } // radians
export interface ShapeAttach { wallId: Id; offset: number; side: Side }
export interface FreeShape {
  id: Id
  levelId: Id
  kind: FreeShapeKind
  mode: ShapeMode
  /** the footprint centre on the plan (for a prism: the outline centre on its wall face) */
  at: Vec2
  /** the bottom above the level floor (box-like shapes: the lowest point before tilting; prism: the outline's lowest point) */
  lift: number
  size: ShapeSize
  rotation: ShapeTurn
  /** a solid's look; a cut keeps it, unused */
  finish: WallFinish
  /** prism only: the outline in the face's own plane, metres, (x along the wall, z = up), centred on `at`/lift, at least 3 points, not self-crossing */
  outline?: Vec2[]
  /** set while attached to a wall (Q14); `at` and `rotation.yaw` then follow the wall (see shapePose) */
  attach?: ShapeAttach
}
// HouseDoc gains shapes: Record<Id, FreeShape>; version: 7. Older saves load with shapes: {}.
```

- **Shape geometry (local frame).** x = width, y = up, z = depth, centred on x and z, bottom at y = 0. box: size. cylinder and cone: an ellipse of size.x by size.z (the card keeps them round: one Diameter), height size.y, cone point up. sphere: an ellipsoid of size (the card keeps one Diameter). wedge: a box whose top slopes from full height at −z to 0 at +z. prism: `outline` in the local x/y plane extruded along local +z by size.z (solid) or −z by size.z (cut, plus 0.01 past the face so it opens cleanly).
- **Pose.** World = translate(at.x, levelBase + lift, at.z) · rotateY(yaw) · rotateX(pitch) · rotateZ(roll) · local. Tilting turns about the shape's own bottom centre. `shapePose(doc, shape)` returns that matrix; for an attached shape it first places `at` and `yaw` from the wall: the point at `offset` along the wall's line (straight walls; a curved wall uses the arc point and its tangent), yaw along the wall, and for a box cut centred in the thickness; for a prism on the face of `side` (its local +z points out of that face).
- **Attached (Q14).** Created by dropping a Cut shape on a wall (Q13) or by the knife. Moves with its wall (move, stretch, junction drag, group move/turn/mirror); deleting the wall deletes it; dragging it slides it along the wall (offset clamped to the wall's length); dragging it more than 0.5 m off the wall's line detaches it (attach removed, the world pose kept). Card: "On wall" with Detach. A wall split keeps each attached shape on the piece holding its offset.

### Rules

- **Q5, Q6 Shape tool**, key 0, last in the toolbar. Its card: Box, Cylinder, Wedge, Cone, Sphere, Knife; Solid / Cut. Click places a 1 m shape (sphere 1 m diameter) on the active level, centre snapped to the point grid; Escape leaves the tool. A Cut box over a wall snaps into it (Q13): faces along it, centred in its thickness, depth = thickness + 0.02, width 1, height 1, lift snapped to the point grid, attached. Solids never snap to walls. The new shape is selected after placing; the tool stays (like the other tools).
- **Q11 Build-mode handles** (one shape selected): white edge, a side arrow on each of the four sides (pull one side, the opposite side stays), a top arrow (height; the bottom stays). Sphere: one radius arrow. Cylinder, cone: a radius arrow and the top arrow. Prism: its push arrow only (Q16). Sizes snap to 0.05 m (Shift 0.01), clamp 0.05..24. Dragging the body slides it on the level plan, centre snapped to the point grid (attached: along the wall). Commits `"Resize shape"`, `"Move shape"`. Handles 14 px clear, like v9.
- **Q12 Edit mode** (one shape): three rings, turn (yaw), tip forward (pitch), tip sideways (roll), 15° steps, Shift free; commit `"Turn shape"`. Attached shapes show only pitch/roll rings for a box (yaw follows the wall) and no rings for a prism.
- **Card** (`"Shape"`): the card row (↺ ↻ Duplicate Delete), Solid / Cut, Width, Depth, Height (or Diameter, Height), Lift (0..top of the highest level), On wall + Detach (when attached), finish picker (solid only). One commit per change.
- **Q15 Knife** (in the Shape tool): hover a straight wall's face (a curved wall: toast "Knife works on straight walls for now", nothing placed). Each click adds a point on that face, snapped to the point grid in the face's own (along, up) coordinates; edges straight; the first point fixes the wall and side. Click the first point or Enter closes; Backspace removes the last point; Escape cancels the outline. Refused (red ghost, click ignored): a point off the face (the face's rectangle from the wall's ends, floor to top, edges allowed), an edge crossing another, closing with fewer than 3 points or zero area. Closing creates nothing yet: the push arrow appears.
- **Q16 Push.** One arrow at the outline's centre, pointing out of the face. Drag in: a `cut` prism, depth up to the wall thickness with a snap to "through" (thickness + 0.02) within 0.03 of it. Drag out: a `solid` prism, depth up to 2 m, finish copied from that wall side. Depth snaps to 0.01. Release at depth 0 places nothing. Commit `"Knife"` creates it (attached). A selected prism shows the same arrow; dragging back past the face switches solid ↔ cut. Commit `"Push"`.
- **Q2, Q17 What a cut carves.** Walls (every piece and band), drawn floors and platforms, the automatic room floors, and solid shapes, on any level, wherever the cut's volume overlaps them. Not slabs, not roofs, not columns, stairs, railings, openings' frames (a cut over a window is allowed; both apply), not other cuts. Solids carve nothing. The card of a cut overlapping a roof or slab says "Doesn't cut roofs or slabs yet".
- **Q4 A cut wall is still a wall.** Rooms, slabs, roofs, openings, joins, junctions, picking rules and every placing rule read the wall line as before. Cuts change meshes only.
- **Q10 Look.** Faces a cut opens take the finish of the object they cut (a wall: the side the cut entered from, else its left side). A cut shape draws nothing in normal use; while selected, or while the Shape tool is active, it shows as a faint white ghost (opacity about 0.15, white edges) that can be picked. View mode and reference mode never show cut ghosts.
- **Q18 Speed.** Each target keeps its uncut geometry cached by a content key; a cut re-applies only to targets whose bounding box overlaps a cutter. While dragging, cuts re-apply at most once per frame; if one frame's re-apply took over 30 ms, that drag stops re-applying and shows the cutter's ghost only, re-applying once on release. Manifold objects are always `delete()`d.
- **Q19 Failure.** A failed cut (manifold throws, or a target is not manifold) leaves that target uncut, gives the cutter a red edge, and toasts "This cut couldn't be made" once per failing cutter. The doc is unchanged.
- **Q21 Everything else.** The brush paints solid shapes (one part, "Shape"), Alt pick-up copies it. Clipboard, duplicate, box select, groups, turn and mirror include shapes (mirror flips a prism's outline and mirrors the pose; a mirrored attached shape stays attached to the mirrored wall with its offset measured from the other end). Levels: shapes above the active level hidden, below answer the select tool only. Bulldoze removes shapes.
- **Q22** Room floors are cut too (a pit); the room still counts as a room.
- **Q23 Limits.** Sizes 0.05..24. A free shape's `at` stays on the lot (refused otherwise, as every placing rule). Lift 0..the top of the highest level. Overlaps are never refused.
- **Not in v10:** cutting slabs and roofs, join/union, knife on curved walls, curved knife edges, a worker (only if the browser test stutters), cuts changing any rule that reads a wall line.
- **Right when.** On the cottage: a Cut box dropped on the front wall snaps into it and the garden shows through; dragging that wall's junction carries the hole; the knife makes a niche (in) and a plaster bay (out); a solid cylinder tipped 15° in edit mode is cut by a sphere; undo and redo restore each exactly; a v6 save loads; the reference houses render unchanged; dragging a cut on the cottage keeps frames under 16 ms (measured); tests, typecheck, lint, build green.

### Integration rules (orchestrator, after the merges, 2026-12-09)

- **Built by** Kiro Opus 5.5 (phase A and the first half of each builder) and three Claude Sonnet sessions (the rest, after Kiro's credits ran out).
- **Groups and clipboard.** A shape on a selected wall travels in the clip's `attached` list with that wall, never also as a selected shape (no double paste); `attachedSelected` keeps its copy selected when it was. A shape selected without its wall: moved, it stays on its wall (and follows a heal that joins that wall into another); copied, it comes off the wall where it stood. Clipboard text carries `attached` and `attachedSelected`; older clipboard text still pastes.
- **Live cuts.** Every shape drag (body, arrows, rings, slide along a wall, push, the knife's push) shows its shape to the cuts through `setCutPreview`; measured on the cottage: a cut box sliding along a wall p50 5.0 ms, p95 6.2 ms, worst 10.1 ms per frame, never degraded.
- **A junction drag** keeps an attached shape at its place on the wall (its offset is re-measured from the end that moved), as openings do.
- **Loading** pulls a shape back into its limits: lift 0..the top of the house, a free shape's centre onto the lot, an attached offset within its wall.
- **History.** A commit that changes nothing records no undo step (for example, turning a shape its wall holds).
- Faces a cut opens get box-projected uvs in metres, so brick and wood show inside a cut.

## v11: object snapping and the connected house (grilled 2026-12-10, Q1–Q16 yes; Q15 corrected twice)

No save format change: saves stay v7 and nothing in them moves. Measured on a test house before the spec
(2026-12-10): walls 0.15 m, faces ±0.075 from the line; a terrace or balcony snapped to wall corners stopped
0.075 short of the outer corner on each side; a balcony top sat 1 cm above the room floor behind it.

### Phase A (orchestrator, tested pure functions)

- `core/wallFaces.ts`: `wallHalfThickness(wall)` and `straightFaces(wall)`. Every new rule reads thickness
  here, never `WALL_THICKNESS / 2`, so per-wall thickness (v12) changes one function.
- `features/snapping`: `snapTargets(doc, levelId, { exclude })`, `pickSnap(p, targets, radius)`,
  `metresPerPixel`, `SNAP_PIXELS = 12`, `useSnapRadius()`, `useSnapMark` + `SnapMarker` (its feature Layer),
  `objectSnapAllowed(event)` (the switch `useUI.objectSnap` on, Ctrl not held).
- `floors/flush.ts`: `flushOutline(doc, levelId, nodes)`, `edgeGrowth`, `overlapsRoom(rooms, nodes)`.
- `walls/smooth.ts`: `smoothBends`, `snapBend`, `wallSmoothBends`, `roofEdgeSmoothBends`, `smoothWall`.
- `stairs/fit.ts`: `fitStair(doc, stair, length, radius)`, `TOO_NARROW`.
- `columns/columnSnap.ts`: `columnSnapTargets(doc, levelId, width)` (use with `pickSnap`).

### Rules

1. **Object snapping (Q4, Q7, Q8).** Targets: wall ends (dot), midpoints (triangle), both faces of straight
   walls (short bar), the line through each straight wall (dashed guide), corners of floors, roofs and voids
   (ring). A face is 7.5 cm from its wall's line, under 2 px at the usual zoom, so each tool gets one or the
   other along a wall (`SnapProfile`): wall and room drawing and junction drags catch the wall lines (whole)
   and no faces, because walls join on their lines; floors, voids, roofs and shapes catch faces along a wall
   and the guide only past its ends. A catch on one line keeps the grid along that line (`resolveSnap`).
   Every tool calls `snapPlanPoint` (one call: switch, Ctrl, targets, pick, grid, marker) and `clearSnapMark`
   when its draft or drag ends; the marker also clears on a tool change. Reach 12 CSS px. Order: a point in reach wins (nearest; tie end > corner > mid); else where two
   lines in reach cross; else the nearest line (face before guide). Object snaps win over the grid; with
   nothing in reach the tool's grid applies as before, then the lot clamp. Objects being drawn or dragged
   never snap to themselves. Holding Ctrl turns object snapping off for that pointer event; the grid popover
   has a "Snap to objects" switch, on by default, not saved. Applies to: wall and room drawing, floor, void and
   roof drafting, dragging their corner points, moving a free shape. The marker shows during the draft or drag
   and clears when it ends or is cancelled. Alt stays the brush's, Shift stays the angle lock.
2. **Flush floors (Q6).** A drawn floor's mesh (flat, platform top and sides, upper-level slab and its edge)
   is built from `flushOutline`: an edge that carries on a straight wall's line from that wall's end (within
   1 cm) is drawn out by the wall's half thickness, so it meets the face. Edges along a wall stay. An end that
   sits inside another wall's span (a T) is not grown, nor one at an L corner whose growth would point towards
   the other wall (it would line up with the inner face; review 2026-12-10). An edge lying wholly along a
   wall next to a grown edge comes back to 2 mm inside that wall's face, so the shared corner is the wall's
   outer corner, not a stub in front of it (user report 2026-12-10). Handles, placing rules, voids and stair holes read the
   saved nodes. The v10 cut pipeline gets the flush outline (its cache key follows it).
3. **No lip (Q6).** A flat drawn floor (height 0) that covers no room (`overlapsRoom` false) is drawn at
   `AUTO_FLOOR_Y - SLAB_PROUD` (a room corner on the floor's edge touches it, it does not cover it) (2 mm under the room floor, so where the room slab reaches under the wall to the
   balcony the room floor wins and nothing flickers in a doorway); one that covers a room keeps `FLOOR_Y`.
   Flush growth is half a wall plus `SLAB_PROUD`, so a grown side never shares a plane with a wall face; an
   edge lying along a wall is never grown.
4. **Roof base (Q9).** Already `levelTop + baseOffset`; only the card label changes: "Base height" becomes
   "Above walls". Saves are untouched.
5. **Stairs (Q11).** While placing or dragging a stair, `fitStair` with the snap reach: a side within reach of a
   face parallel to the climb sits on it; an opposite face 0.9–1.2 m away sets the width and centres the stair;
   nearer than 0.9 m the toast "Too narrow for a stair (min 0.9 m)" shows and the drop is refused; further than
   1.2 m the width stays. Ctrl and the switch turn it off as for every object snap.
6. **Columns (Q2f).** Column placing and dragging pick from `columnSnapTargets` (wall ends hold the centre; a
   face holds one side flush; a corner, two) with the marker; then the grid.
7. **Smooth curves (Q15).** Dragging a wall's bend sphere or a roof edge's bend handle catches the smooth bend
   (tangent to the neighbour before or after) within the snap reach, with the marker (mark 'mid' at the
   handle). v44: for a wall the reach is measured from the pointer itself, not from the 25 cm step it falls in
   (`bendUnder`), so a smooth bend off the steps is caught zoomed in too. Ctrl and the switch turn it off. The wall card in edit mode gets "Make smooth" (`smoothWall`): the
   wall and the roof edges sitting on it take the smoothest bend, one commit, one undo step; disabled when there
   is nothing to follow. The user's saved bend stays until they act.
8. **Not reproduced:** the faint line through the user's roof (screenshot 2026-12-10); a top view of a copy of
   the house shows a clean roof.

## v12: repeat and saved parts, stairs of any shape, wall thickness (grilled 2026-12-10, Q1–Q13 yes)

From the drawing board round (ROADMAP, 2026-12-10). Save format v8: old saves load unchanged and look the same
(checked by a geometry fingerprint of the four reference houses and the user's house: identical before and
after phase A). Measured before the spec: a commit with 2,000 stored shapes took 285 ms and 2,000 meshes
about 27 ms a render, while a pointer pick over them took 0.33 ms; so repeat copies are never stored, and
column and shape copies are drawn instanced.

### Phase A (orchestrator, done)

- `core/wallFaces.ts`: `wallThickness`, `wallSides` (`{ left, right }` face distances from the line),
  `wallReach`, `faceToward(wall, direction)`, `straightFaces`, `WALL_THICKNESS_MIN/MAX` (0.05, 0.6). Every
  rule reads these; walls, joins (square ends and mitres), slabs, flat roof supports, railings, room
  outlines, the stair crossing rule, shapes on faces and push depth already follow a wall's own thickness.
- Types and save v8: `Wall.thickness?`, `Wall.offset?` (body middle off the line towards the left normal),
  `Opening.depth?` (`'left' | 'middle' | 'right'`), `Stair.kind? turn? split? railing?`, `HouseDoc.repeats`
  (`Repeat`: members, along, count, across?, acrossCount?), `SelectionKind` `'repeat'`.
- `core/view.ts`: `houseView(doc)` and `useView(selector)`: the stored doc plus repeat copies (the expansion
  is a stub in `features/repeat/expand.ts`). Mesh lists read it. `core/virtual.ts`: `virtualId`,
  `virtualOf`, `assertNoVirtual` (dev builds throw if a copy is ever committed or saved).
- A reversed wall keeps its body and frames in place (offset and depth swap sides); walls that differ in
  thickness or offset never merge into one.

### Rules: repeat and saved parts (Q2–Q5)

1. **Make a repeat.** The card row gets "Repeat" for any selection of objects (one or many) that holds no
   room, no cut shape and nothing already in a repeat; otherwise it is disabled with a title saying why.
   It makes one `Repeat` of the selection (walls bring their openings, as groups do; an opening selected
   alone repeats along its own wall), count 3, along +x, spacing = the selection's plan width along x but
   at least 0.5 m, and selects the repeat. One commit "Repeat".
2. **What a repeat is.** Its members stay ordinary objects; copies are worked out on every change of the
   house (`expandRepeats`) and never stored. Copy (i, j) is each member moved by i·along + j·across (copy
   (0, 0) is the member). Moving a member's original moves every copy; editing it (finish, size, height)
   shows on every copy. Copies of walls, openings, floors, roofs, stairs and voids are drawn as those
   objects are (walls with their openings cut, joined to each other); they are not part of rooms, slabs,
   snapping or any placing rule. At most 200 such copies per house (the count field stops there, with a
   toast); columns and solid shapes are drawn instanced, up to 5,000 copies a repeat. Repeated openings
   step along their wall: a copy that would leave the wall or overlap another opening is not drawn, and the
   card says how many did not fit.
3. **Selecting.** Clicking any copy or any member selects the repeat (outline on all of it). The repeat's
   card: Direction (→ x, ← x, ↓ z, ↑ z, Up; Along wall for an opening repeat), Spacing (0.05–24 m), Count
   (1–1000), a "Grid" switch that adds a second Direction, Spacing and Count (total copies at most 5,000),
   "Edit original" (selects the members, so they can be edited as usual), "Break apart" (every copy becomes
   a stored object, one commit; refused with a toast above 2,000 objects), and the card row's Delete
   (removes the repeat and its members). A pull arrow at the last copy along the first direction sets the
   count by dragging (one commit on release).
4. **Members leave.** Deleting a member removes it from its repeat; a repeat left with no members is
   removed. Copying, duplicating or saving a selection with a repeat in it carries the repeat along.
5. **Saved parts.** The card row gets "Save as part" for any selection: an inline name field in the card
   (default "Part 1", "Part 2", ...) and Save. Parts live in this browser (`localStorage`
   `house-builder:parts`: name, the clipboard text of the selection, saved time), shared by every house.
   A "Parts" button in the top bar opens a list: each part with Place (starts placing it as a paste does,
   commit "Place part") and Delete. Placing copies it into the house, so the house file never needs the
   part list.

### Rules: stairs (Q6–Q8)

6. **Shapes.** Straight (as before), L (a quarter turn on a square landing), U (a half turn on a landing the
   width of both flights) and spiral (round a 0.2 m post). The stair tool's card and a selected stair's card
   get Shape (Straight, L, U, Spiral) and, for L, U and spiral, Turn (Left, Right, seen climbing). Risers
   as today (`stairRisers`, at most 0.18 m each), treads 0.28 m. L and U: the landing comes after
   `split` risers (default half, rounded down; the card shows it as "Landing after" a number of steps, 2 to
   risers − 2), its top at split × rise; the second flight starts from the landing's side. Spiral: `at` is
   the post's centre, `dir` the way the first tread points, 30° per tread, outer radius = 0.1 + width.
7. **Width.** 0.6–2.0 m in steps of 0.05. Below 0.9 m the stair is placed, and its card shows "Narrower
   than 0.9 m: fine for a loft, tight for a home". The v11 fit between faces uses the new range and drops
   its refusal toast (a fit below 0.6 m leaves the width as it was).
8. **The hole and its railing.** Every stair cuts its own footprint out of the slab above (as before, now
   the real L, U or spiral outline). A stair placed from v12 on has `railing: true`: a railing runs round
   its hole on the level above, with the void railing's look, except along the edge where the stair
   arrives (the head of the last flight; for a spiral, the last tread's sector) and wherever a wall stands
   or there is no floor beyond (as void railings). Stairs saved before v12 have no railing until switched
   on in their card ("Railing" switch). Placing and moving follow the stair rules as before with the real
   outline: it must stay on the lot and cross no wall.

### Rules: wall thickness and window depth (Q9–Q12)

9. **Thickness.** The wall tool's card and a selected wall's card get Thickness: picks 10, 15, 20, 30 cm
   and a field 5–60 cm in 1 cm steps. A selected wall also gets a thickness arrow out of its outside face
   (the face with no room; with rooms on both sides or neither, its left face), middle of the wall, half
   way up; dragging it sets the thickness (1 cm steps, 1 mm with Shift), one commit "Wall thickness".
10. **Which face stays.** Changing a wall's thickness keeps its outside face where it is (the side with no
    room, found with the room outlines of its level) and grows or shrinks the wall inwards. With rooms on
    both sides or neither it grows equally both ways (the offset stays).
11. **Drawing by a face.** The wall tool's card gets "Draw on": Centre (as before), Left, Right of the line
    as you draw it. Left puts the whole wall to the left of the drawn line (offset = +thickness/2), Right
    to the right. New walls take the card's thickness and this offset. The drawing ghost shows the real
    body.
12. **Window and door depth.** The opening card gets Depth: Outside, Middle, Inside when exactly one side of
    its wall has a room (Left, Middle, Right otherwise). Middle is today's frame, centred in the body. Outside
    or Inside: the frame is 8 cm deep, standing 2 cm proud of that face; the glass and door leaf sit in it.
    The hole's sides (reveals), top and sill wear the finish of the other face, the one the recess opens to.
    Middle keeps today's chalk reveals.
13. **Not in v12:** repeats that follow a curve, sharing parts as a file, winder stairs, gable and cone roofs
    that follow a thick wall's face (they still sit as on a 15 cm wall), copies that count as walls for rooms
    and slabs, repeating cut shapes, height freedom, walking inside, cutting slabs and roofs.

## v13: height freedom (grilled 2026-12-11, Q1–Q18 yes)

Words: a level's **base** is where its floor is, in metres above the ground. An object's **bottom** is where it stands, in metres above its level's floor (0 = on the floor). A wall's **top** stays as v5 has it: metres above its level's floor.

### Save v9 (phase A)

1. `Level.base?`: metres above the ground, a multiple of 0.05. Absent = stacked: the level below's base + its height + `SLAB_THICKNESS` (the ground's is 0). `HouseDoc.levels` is always sorted by base, lowest first; ties are refused.
2. `Wall.base?`, `Column.base?`, `Stair.base?`: the object's bottom, 0..`PLATFORM_HEIGHT_MAX`, a multiple of 0.05; absent or 0 = on the floor (0 is never stored).
3. `FloorShape.height` may be negative on the ground level only, down to −`SUNKEN_DEPTH_MAX` (1.2 m); on any other level it stays 0..1.2.
4. `Stair.climb?`: metres from the stair's bottom to its top, 0.15..(the room to the next level). Absent = up to the floor of the next level up (as v12).
5. Versions 1–8 load unchanged (none of these fields). A save with levels out of order, two levels at one base, or a field out of range is refused like any bad save.

### Levels at any height (track L)

6. The level card gets "Starts at" (`NumberField`, 0.05 steps, shown "+1.50 m"). Its range: at least the level below's base + 0.5 m; at least the level two below's top + `SLAB_THICKNESS` (a level overlaps at most the one right below it); at most the level above's base − 0.5 m, and such that the level above still keeps its own rule. Pressing "+" adds a stacked level on top as today. Each change is one commit "Level height"; levels above that are stacked (no base) move with it, levels with a base stay.
7. The level list on the left shows each level's base under its name ("+1.5 m", "G" for the ground) and stays in base order.
8. A level's slab lies under its own rooms only (as today); walls of a level with a base stand on that base. Everything that asks for "the level below/above" gets it by base (phase A keeps the list sorted, so the list order is the base order).
9. Tall walls (v5 `heightTo`) can only reach levels above by base, as today.

### Standing on platforms (track P)

10. A wall, column or stair drawn (or placed by the tool) with its foot on a platform gets `base` = that platform's height (the highest platform under the foot; a wall: under its middle). Its card gets "Stands at" (0..1.2, 0.05 steps, one commit "Stands at").
11. A wall standing at b is drawn from b up to its top (`wallTop`, unchanged), so a wall on a platform is shorter; its openings' sills are measured from the wall's bottom, so they move up with it (a window keeps its distance above the platform). A wall whose bottom is at or above its top is refused ("A wall needs height").
12. Raising, lowering or moving a platform carries the walls, columns and stairs standing on it (base equal to the platform's old height and foot on it) in the same commit.
13. Walls join on plan as today whatever their bottoms; each keeps its own bottom and top (a step shows at the corner).
14. Repeat "Up" (v12 rule 2) is offered for walls and columns: each copy's base rises by i × the step (refused past 1.2 m above the floor or into the level above).
15. A repeat keeps a member wall that a wall tool splits or joins (the pieces become members), and drops members of a deleted level; a repeat left empty goes (v12 leftover e).

### Floors and stairs (track F)

16. A drawn floor on the ground level can go down to −1.2 m (its arrow and card field go below 0): it cuts a hole of its outline in the ground (the lot's top band and the bands below, to that depth); the hole's sides take the floor's `sideFinish`. Walls standing on it are not lowered in v13 (base stays ≥ 0).
17. A stair rises from its bottom by `climb`. With no climb it goes to the next level's floor (as v12). When placed or moved so its head lands on a platform or a raised level's floor that is higher than its bottom and below the next level, its climb is set to reach it (one commit with the move). Its card gets "Climb" (0.05 m steps, at least `STAIR_CLIMB_MIN` 0.15 m). A platform less than 0.15 m above the stair's bottom is not a landing. A stair that ends below the next level's floor cuts no hole; one that reaches it cuts its hole as v12.
18. A stair's hole is checked against the walls of the level it reaches: a wall of that level crossing the hole refuses the stair ("A wall upstairs stands over this stair") (v12 leftover a).

### Small

19. The wall thickness arrow points out of the outside face (dragging out makes the wall thicker, the outside face still stays put: the body grows inwards). (v12 leftover f, by the orchestrator.)

### Not in v13

Railings on raised edges; gable walls cut by the roof; sunken floors upstairs; walls standing below 0; keeping the outside face when a wall is thinned; reveals on curved walls; a preview while pulling a repeat's arrow; looks; walking inside.

## v14: standing inside, plan and elevation, typed sizes, hide and lock, cuts through slabs (grilled 2026-12-12, Q1–Q24 yes)

Words: the **camera mode** is how the house is looked at: Orbit (today's camera), Plan, Elevation, Walk. The **walker** is the person whose eyes the Walk camera is. An object is **hidden** when it is not drawn, **locked** when it is drawn but cannot be picked.

### Save v10 and foundations (phase A)

1. `hidden?: true` and `locked?: true` on `Wall`, `Opening`, `FloorShape`, `Void`, `RoofShape`, `Column`, `Stair`, `FreeShape` and `Repeat` (absent = false; `false` is never stored). `HouseDoc.version: 10`. Versions 1–9 load unchanged. A v9 or v10 stair whose stored `climb` would take its top past the floor of the level above is cut down to reach that floor on loading (the field is then left out), never refused (Q23).
2. `core/visibility.ts`: `isHidden(doc, kind, thing)` and `isLocked(doc, kind, thing)`. A repeat member is hidden or locked when its repeat is (Q21: locking one member locks the whole repeat); repeat copies follow their member; an opening, and a shape attached to a wall, follow their wall. Every mesh layer skips hidden objects (nothing drawn, no ghost, no handle). Locked objects are drawn and still answer the pointer (a locked wall still takes a window and stops a click), but they can never become the selection: one filter in `useUI`'s `setSelection` / `setSelected` drops them. Hidden objects still count for everything else: joins, rooms, openings in a hidden wall, slabs and ceilings from hidden walls, cuts (Q13).
3. `useUI.cameraMode: 'orbit' | 'plan' | 'elevation' | 'walk'` (start 'orbit', not saved) and `useUI.elevationSide: 0 | 1 | 2 | 3` (the side the house is seen from: 0 south, the camera at +z looking towards −z; 1 east, from +x; 2 north, from −z; 3 west, from −x). `CameraRig` renders one rig per mode, each in its own file under `src/scene/camera/` (`OrbitRig` is today's rig, moved unchanged). A top-bar switch with four buttons Orbit, Plan, Elevation, Walk sits where the top-down button is today.
4. Constants: `PLAN_CUT_HEIGHT = 1.2`, `EYE_HEIGHT = 1.6`, `WALKER_RADIUS = 0.25`, `WALK_SPEED = 1.4`, `RUN_SPEED = 3`, `STEP_UP = 0.3`, `WALKER_HEIGHT = 1.8` (the body's height, for doorways).
5. `src/scene/walk/walker.ts` (interface by phase A, behaviour by the Walk track): `walkWorld(doc): WalkWorld` (the house as the walker meets it, built once per doc) and the pure `walkStep(world, state, input, dt): WalkState`, where `WalkState = { position: Vec3 /* the feet */; yaw: number; pitch: number; falling: number }` and `WalkInput = { forward, back, left, right, run: boolean; look: { dx, dy } }`.

### Camera modes (tracks W and P)

6. Orbit and Plan are editing modes: every tool works. Elevation and Walk are looking modes: choosing one enters View mode (v8.1) for you, and leaving them (Esc, V, the Orbit or Plan button) puts back exactly what View mode puts back (Q19). Switching between Elevation and Walk stays in View mode.
7. **Plan** (T toggles Orbit ↔ Plan, replacing the old top-down toggle; the `topDown` field goes): an orthographic camera looking straight down at the active level, which pans (middle drag, WASD) and zooms (wheel) but never turns. The active level's walls are cut at `PLAN_CUT_HEIGHT` above their own bottom (as the cutaway's "down" cuts them at 0.3 today), so a window whose sill is under 1.2 m and top above it shows as a gap; the cut top of each wall is drawn in a dark section colour (`#2e2b28`), a flat fill. Levels above the active one and all roofs are hidden. Grid, handles, arrows and cards work as in Orbit. Leaving Plan brings back the Orbit view as it was.
8. **Elevation**: an orthographic camera looking horizontally at the whole house from one side (rule 3's `elevationSide`, start 0), framing it with a margin; arrows at the screen's sides turn to the next side (also ← and →). Every level is shown whole (the slice is the top level), roofs shown, no grid, no cutaway. A thin line at each level's floor across the house with its height ("+3.2", "G") at the left, and the ground drawn as a line (the lot's top edge).
9. **Walk** (Q7, Q8, Q16, Q22): pressing Walk shows the message "Click a floor to stand there"; the click puts the walker's feet on the highest walkable surface under the point (rule 10), facing away from the orbit camera. WASD or the arrows move at `WALK_SPEED` (Shift: `RUN_SPEED`); with the pointer locked (a click locks it) moving the mouse looks around; where the pointer cannot be locked, dragging with the left button looks. Pitch stays within ±80°. Touch: the left half of the screen moves (a virtual stick), the right half looks. Esc frees the pointer; a second Esc (or the Walk button) goes back to the orbit view left. Every level is drawn whole (no cutaway, slice = top level) while walking, roofs shown.
10. **What the walker meets** (Q9, Q10, Q20):
   - Walls (their body, curved too, at their thickness and bottom/top) stop a body of radius `WALKER_RADIUS`; a door (an opening whose sill is ≤ `STEP_UP` and whose top is ≥ `WALKER_HEIGHT` above the floor) lets the body through where it is wider than 2 × radius, whatever fills it (changed 2026-12-12 with the user: a glass opening at floor height is a sliding door; the user's house has no other way in); windows (sill above `STEP_UP`) stop it. A wall stops the walker only where it overlaps the body's height (feet to feet + `WALKER_HEIGHT`).
   - Columns and solid shapes stop it; cut shapes never do. Hidden objects neither show nor stop it.
   - Cuts (added 2026-12-12 with the user): the walker meets what a cut leaves, as drawn. A cut shape takes, out of exactly what it cuts on screen (walls, slabs, floors, platforms, roofs, solid shapes: whatever the renderer cuts), the space inside its plan outline (the outline round its corners seen from above) between its lowest and highest point. What stays above and below that space still stops or carries the walker. So a cut through a wall from the floor to at least `WALKER_HEIGHT` is a doorway (what stays under it, at most `STEP_UP` high, is a step), and a cut through a slab or floor is a hole the walker falls through. Whether a hidden cut shape cuts follows the screen too.
   - The feet stand on the highest surface under them that is at most `STEP_UP` above the feet: the lot (0, or a sunken floor's height in its hole), platforms, a level's slab under its rooms and drawn floors, and stairs (each riser is a step up, so a stair is climbed by walking at it). Higher surfaces stop the walker like a wall. With nothing within `STEP_UP` below, the walker falls (9.8 m/s², softly, no damage) to the next surface down.
   - The lot's edge stops the walker. A walker that starts inside a body (a wall, a column) is pushed to the nearest free point.
   - Moving into a wall slides along it (the part of the move along the wall is kept).

### Drawing and measuring (track S)

11. **Typed sizes** (Q11, Q18): while a drawing is in progress (the wall and room tools: during the press-drag; the floor and roof tools: once the outline has a point), typing digits, ".", "c", "m", "x" builds a size shown in a small box by the cursor ("4.2", "420cm", "4x3"), and the 1–0 tool keys do not switch tools meanwhile. Wall tool: the wall being dragged takes that length along the drag's direction (as snapped now), shown at once in the ghost; the release (or Enter) places it. Room tool: "4x3" makes the rectangle 4 along x and 3 along z from the press point, towards where the drag points; a plain "4" sets both sides (a square) until "x" is typed. Floor and roof tools: Enter places the next point at that distance from the last one, towards the pointer. Backspace edits the box; Esc clears it, a second Esc cancels the drawing. A length label ("4.20 m") shows on the segment being drawn and on each segment of the outline in progress. Units: metres, or centimetres with "cm"; a size clamps to the tool's own limits.
12. **Measure** (Q12): a tool (M) in the tool bar after Shape. Click a point, click a second. A point is where the pointer hits the house (any wall, floor, roof, stair, column or shape), else the active level's floor plane; its plan position then snaps like the wall tool's press (wall ends, faces, corners, the grid; Ctrl off), keeping its height. It shows a line, its length ("3.45 m"), and when the ends differ in height also "across 3.20 m · up 1.30 m". A third click starts a new pair. Esc or another tool clears it; it is never saved. Works in Orbit and Plan (not in Elevation or Walk, where no tool works); heights read from the "up" figure.

### Hide and lock (track H)

13. Every object card (and the group card) gets Hide and Lock switches; H and L toggle them for the selection. Hiding or locking clears the selection of that object. One commit each ("Hide", "Lock").
14. Box select, select all, Bulldoze, delete and paste-over skip locked objects; tools that change an object in place (paint, the knife, dragging its handles) leave a locked one alone (paint and knife toast "Locked"); adding a window to a locked wall is allowed; a wall drawn or pasted to meet a locked wall still splits it at the meeting point as walls always do, both pieces staying locked and in place (decided 2026-12-12: the locked wall does not move or change shape); a locked object cannot be moved by a group move. Deleting a level still deletes everything on it; while it holds locked objects its button reads "Delete level · n locked" (there is no confirm step). A platform still carries a locked rider. Duplicate, copy and Save as part never include locked or hidden objects (decided 2026-12-12 for parts: they are a copy). A locked opening or attached shape still moves with its wall when the wall moves (it cannot stay behind without one).
15. A "Hidden and locked" button in the top bar (shown only when there are any) opens a list: each entry with its kind and level and Show / Unlock; "Show all" and "Unlock all" at the top. It is the only way back to a hidden or locked object.
16. Hidden objects stay hidden in every camera mode; locked ones look and block as normal (rule 10).

### Cuts through slabs and roofs (track C)

17. A cut shape (v10) that passes through a level's slab (its rooms' slab and drawn floors above the ground) or a roof makes a hole of the shape's section in it, as it does in a wall: the hole's sides take the slab's edge finish (the roof's underside finish for a roof), and the ceiling under that slab gets the same hole. A cut on the ground keeps v10's pit. No glass or railing is added (Q14).

### Small and loose ends (track L)

18. A level card gets "Add level above": a new level between this one and the next (by base), starting halfway between (rounded to 0.05 m), as tall as the room under the level above but never less than `LEVEL_HEIGHT_MIN` (it may reach into the level above, as v13 rule 6 lets a level overlap the one below it), allowed only when there is at least `LEVEL_GAP_MIN` on each side and the stack still keeps v13 rule 6 (else the button is disabled with the reason as its title). "+" still adds on top (Q3).
19. Rotating or mirroring a lone platform carries what stands on it, as moving does (v13 rule 12).
20. Break apart of a wall repeat whose copies stand straight above the member stays refused (the copies would stand inside the member wall), now with the reason "These copies stand inside the wall they repeat" instead of "A wall already stands here". (Changed 2026-12-12 while writing the brief: a raised copy keeps the member's top, so it overlaps it.)
21. No grass line shows at a sunken floor's rim: the pit's sides reach up to the room floor's top.
22. A stair's climb is never more than reaches the floor of the level above, in the Climb field and in `stairProblem` ("A stair can't go through the floor above").

### Not in v14

Placeable railings and railings on raised edges; glass in cut holes; editing in Walk or Elevation; typed angles; a section view at a chosen height; a walker that crouches, jumps or opens doors.

## v15: safety and roof freedom (grilled with the advisor for the user, 2026-12-12, Q1–Q8 yes; every rule here is "(advisor, for the user)")

Words: a **railing** is a placed object: a line of posts and rail, glass, or a low solid wall (a **parapet**), along a polyline on a level. A **handrail** is a stair's own rail. A **pitched** roof is any roof that is not flat. A wall **up to roof** rises from its foot to the underside of the pitched roof above it.

### Save v11 and foundations (phase A)

1. Types (`core/types.ts`):
   - `RailingKind = 'bars' | 'glass' | 'solid'`.
   - `Railing { id; levelId; nodes: Vec2[] /* ≥ 2, an open polyline */; kind: RailingKind; height: number /* metres, RAILING_MIN..RAILING_MAX */; finish: TrimFinish; base?: number /* v13 rule: metres above its level's floor where it stands; absent = 0 */; hidden?: true; locked?: true }`.
   - `HouseDoc.railings: Record<Id, Railing>`; `HouseDoc.version: 11`.
   - `Stair.handrail?: 'left' | 'right' | 'both'` (absent = none).
   - `Wall.toRoof?: true` (absent = the wall keeps its height).
   - `RoofStyle` gains `'hip' | 'shed' | 'butterfly'`. `RoofShape.highEdge?: number` (shed: the edge whose side is high; absent = 0).
   - `SelectionKind` gains `'railing'`; `ToolId` gains `'railing'`; visibility and lock kinds gain `'railing'`.
2. Constants: `RAILING_MIN = 0.3`, `RAILING_MAX = 1.5` (`RAILING_HEIGHT = 1` stays the default), `HANDRAIL_HEIGHT = 0.9` (over the treads' nosing), `RAILING_POST_GAP = 0.12` (clear gap between bars), `PARAPET_THICKNESS = 0.15`, `GLASS_RAIL_THICKNESS = 0.02`.
3. Save v11: versions 1–10 load unchanged (`railings: {}`, no handrails, no `toRoof`). A railing with fewer than 2 nodes, or a height out of range, is pulled into range or dropped the way other objects are (follow the save.ts pattern). A v11 save round-trips every new field. `emptyDoc()` has `railings: {}`.
4. Every place that walks every record of the doc (copy/paste, duplicate, delete, groups, clear the lot, level delete and level move, houseView, ids, bounds, `objectCount`, `framing.houseBox`, hide/lock lists) knows railings; railings ride platforms (v13) and repeats like columns do.
5. `features/roofs/surface.ts`: `roofSurfaceAt(doc, roof, p): { top: number; under: number } | null`, world heights of the roof's upper surface and underside straight above plan point `p` (null outside the roof's outline). Phase A implements it for flat, gable and cone exactly as RoofMeshes draws them; the roof track adds the new styles. It is the one source of truth for "up to roof" walls, the walker and Measure.

### Railings and handrails (track R)

6. **Railing tool** (key `R` if free, else the next free letter; its button joins the bottom toolbar, which must still fit at 800 px wide: icon-only labels below the existing breakpoint if needed). Click points, double-click or Enter ends, Esc cancels; typed sizes work as for walls. Points snap to the edges and corners of floors, platforms, slabs and flat roofs of the active level (and to object snapping, v11). The railing stands on the highest walkable surface under its first point at most on its level (v13 "Stands at").
7. **Kinds, as drawn:** *bars*: a post at each corner and every ≤ 1.0 m between, vertical bars with a clear gap of RAILING_POST_GAP, a top rail; *glass*: posts at the corners and every ≤ 1.0 m, a glass panel (the clear glass material) between, a top rail; *solid*: a wall-like body PARAPET_THICKNESS thick, centred on the line, with the trim finish's colour. Height measured from its foot. (2026-12-18) A **corner** is an end, or a node where the line turns by more than `RAILING_CORNER_TURN` (10°); between corners the line is laid out as one stretch, measured along it: posts (and a fence's posts, every FENCE_POST_GAP) evenly along the stretch, bars and pickets evenly along each bay, each turned with the straight piece it stands on; rails, glass, panels, slats and wires are cut into one flat box per straight piece. A curve (sampled at ≤ 3° per piece) is therefore one stretch, not a post every 10 cm. A line whose every turn is a corner draws as before (less a glass panel of no or negative length on a piece shorter than a post, which the old layout drew); a straight edge with an extra node on it, or a bend of 10° or less, is one stretch, its posts spaced again along it.
8. **Card:** kind, height (− / + by 0.05, typed), finish, Hide, Lock, Delete, Duplicate. Node handles move points (like roof nodes); dragging the line moves it.
9. **"Railing on free edges"** on the card of a floor, platform, flat roof or a level's slab: one undo step that adds one railing per run of free edges (edges not along a wall of that level, nor along a void's own railing): bars by default, solid on a flat roof. A one-off: the railings don't follow later edits. Pressed again it adds nothing where a railing already runs along an edge.
10. **Stair card: "Handrail: none / left / right / both"**, seen climbing. The handrail follows each flight's side at HANDRAIL_HEIGHT over the nosing line, across landings, round the outside of a spiral, with a post at each end; trim finish of the stair.
11. **Walker:** every railing and handrail stops the walker (a body from its foot to its top, whatever its height). Measure hits them. Plan cuts and Elevation draw them.
12. Hide, lock, copy, paste, duplicate, repeat, groups and Delete work on railings as on columns.

### Roof styles (track F)

13. **Shed:** one plane, lowest along the edge opposite `highEdge` and rising at `pitchDeg` towards `highEdge`. Rectangles only, like gable (`isRectangle`); the card picks the high side ("High side" control, or an arrow on the edge).
14. **Butterfly:** like gable (rectangles, ridge axis by `ridgeAlongFirstEdge`, slopes A and B by `pitchDeg`/`pitchDegB`) but the two slopes fall *inward* to a valley on the centre line.
15. **Hip:** every edge slopes up at `pitchDeg` from its eave; the faces meet along the outline's **straight skeleton** (any simple polygon of straight edges, concave too: L, T and U plans; curved edges refused with "A hip roof needs straight edges"). Overhangs per edge as today (the eave moves out, the slopes keep their pitch). Fallback, decided ahead: if the skeleton is not right after three worker reports, hip ships for convex outlines only, refuses the rest with "Hip roofs need a convex outline for now", and OBSTACLES.md says so.
16. All three: overhang per edge, thickness, base offset, finishes per side, cuts (v14), Measure, Plan (hidden like other roofs) and Elevation work as for gable. `roofSurfaceAt` covers them. The Roof tool's style buttons and the roof card's style switch offer them (`restyled`).

### Walls up to the roof (track F)

17. A wall's card shows **"Up to roof"** when a pitched roof of its level covers some of its line. On, the wall's top follows `roofSurfaceAt(...).under` along its line (sampled finely enough that the top is straight between roof creases), from its foot; where no roof covers it, it keeps its own height. Off by default. Curved walls may be refused in v15 ("Up to roof needs a straight wall for now").
18. Openings, cuts, finishes and bands work on the raised part; an opening may be placed in it (its top must stay under the wall's top there).
19. The roof stops drawing its own gable/shed end triangle exactly where an "up to roof" wall runs along that end; elsewhere the triangle stays.
20. The walker, Measure, Plan and Elevation take the raised wall as drawn.
21. **Flat roofs are walkable** (added after review): a flat roof's top is a walker surface over its outline as drawn, cut as the screen cuts it; pitched roofs are never stood on and stop the walker (read in 0.25 m squares under the roof). Walk mode still starts where the user clicks, on the clicked surface.

### Checks for v15 (done criteria, on a copy of the user's house)

- A railing on the free edges of the terrace and of a flat roof (solid there); the walker stops at both.
- A stair with "both" handrails; the v14 stair walk (porch → front glass → stair → upstairs → back down → out) still works.
- A hip roof on an L-shaped outline; a shed roof with a wall "Up to roof" and a window in its raised part; a butterfly roof.
- A v10 save loads unchanged; the six fingerprints match; checks green; a reviewer per wave.

## v16: openings and facade (grilled with the advisor for the user, 2026-12-12, Q1–Q4 yes with changes; every rule here is "(advisor, for the user)")

Words: an opening's **shape** is its outline on the wall: rect (as before), **arch** (straight jambs and a curved head), or **round** (a circle). An arch's **rise** is the head's height over its **springing** line (where the jambs end). A **corner window** is two openings that meet at the corner of two walls with no post between them. A **facade layer** is a set of louvres, a screen or boards standing just in front of one face of a wall. A **join** makes several solid shapes draw as one.

### Save v12 and foundations (phase A)

1. Types (`core/types.ts`):
   - `OpeningShape = 'rect' | 'arch' | 'round'`. `OpeningSpec.shape?: OpeningShape` (absent = rect) and `OpeningSpec.rise?: number` (arch only, metres; absent = width / 2, a semicircle; always ARCH_RISE_MIN..min(width / 2, height), re-clamped whenever width or height changes).
   - `FacadeKind = 'louvreV' | 'louvreH' | 'screen' | 'boards'`. `Facade { kind: FacadeKind; gap: number /* metres from the face to the layer's back */; depth: number /* each member's depth out from the wall */; size: number /* each member's width (louvres, boards) or the panel's thickness (screen) */; spacing: number /* centre to centre (louvres, boards) or hole pitch (screen) */; finish: TrimFinish; overOpenings?: true /* louvres only: run across the wall's openings */ }`. `Wall.facade?: Partial<Record<Side, Facade>>` (absent = none), keyed by side like `finish`.
   - `FreeShape.join?: Id` (absent = not joined; members of one join share the id).
   - `HouseDoc.version: 12`.
2. Constants: `ARCH_RISE_MIN = 0.05`; round openings `ROUND_MIN = 0.2`, `ROUND_MAX = 3`; corner windows `CORNER_ANGLE_MIN = 60`, `CORNER_ANGLE_MAX = 150` (degrees, the inside angle between the two walls); facade defaults and limits: gap 0..0.5 (default 0.05), depth 0.02..0.4 (0.1), size 0.02..0.3 (0.05), spacing size + 0.01 .. 1 (0.15).
3. Save v12: versions 1–11 load unchanged (no shapes, no facades, no joins). `shape` other than the three is refused like a bad field; `rise` is pulled into ARCH_RISE_MIN..min(width/2, height); a round opening's height is set to its width; a facade's numbers are pulled into their limits and a bad kind drops that side's facade; a `join` held by fewer than two solid shapes on one level is dropped. A v12 save round-trips every new field. Saved parts follow `HouseDoc.version` as they do today.
4. Phase A carries the new fields everywhere data moves, so the tracks work in new files plus their cards: every place that copies, splits, heals, mirrors or turns a wall (`walls/graph.ts`, `core/group.ts`, clipboard, repeat, save) carries `facade` the way it carries `finish` (a mirror that swaps the finish sides swaps the facade sides too). Copy, paste, duplicate, groups and repeats carry `join` with fresh join ids (a pasted copy of a joined set is its own join).

### Opening shapes and curved openings (track O)

5. **Shape on the opening card:** "Shape: Rect / Arch / Round" for every fill; "Rise" (− / + by 0.05, typed) shows for an arch. A round opening's width and height are one "Diameter" field, and its fill may be glass or none (a door fill switches it to rect first, one undo step, with a toast "Doors are rect or arch"). Changing shape keeps width, sill and the top where it can; the opening's limits (end margins, overlaps, wall top, `openingTopOver`) use its bounding box as today.
6. **As drawn (Orbit, Plan, Elevation, cuts):** the hole in the wall is the shape (no square corner left above an arch). Method: `wallBoxes` keeps the opening's bounding box; the wall pieces inside the span that border the curve (above an arch's springing; above and below a round opening's centre) are split at stations along the curve (at least 16 per half circle and at most 5 cm apart) and each such prism gets a per-corner `bottom` (over a curve) or per-corner `top` (under a round's lower half), the way v15 gave prism corners a `top`; a piece crossing a lower band's height is split there with its corners clamped to each side. The plan cut (PLAN_CUT_HEIGHT) clamps these like any piece, so a round window crossing 1.2 m shows the chord there. the frame follows the shape (an arch's head is a bent frame, a round frame is a ring); glass fills the shape, and bars and crossbars are clipped to it; a door leaf's head follows the arch. On a curved wall the shape is laid out in the wall's unrolled (along, up) frame and swept along the arc, like curved glass today.
7. **Curved walls:** doors, double doors and bare holes on a curved wall follow the arc as glass does since v8 (their frame, leaf and the wall pieces beside them bent along the arc); `flatOpeningFits` no longer limits any fill. A door leaf on a curve is bent; it opens as today. This redraws old saves that have such an opening (by at most the 5 cm bow); none of the seven fingerprint houses has one, so their fingerprints must not change.
8. **Walker:** an arch is a doorway only if its sill ≤ STEP_UP and its springing is ≥ WALKER_HEIGHT above the floor; a round opening is never a doorway. Other walker rules unchanged.

### Corner windows (track O)

9. **Derived, never stored.** A **corner end** is a wall end where exactly two walls meet, both straight, with an inside angle in CORNER_ANGLE_MIN..CORNER_ANGLE_MAX. Two openings form a corner window when: each one's span ends exactly at the same corner end (offset ± width/2 = 0 or the wall's length, within 1 mm); both are glass or both are none; both are rect; their sills and heads are equal as world heights (level base + wall base + sill), within 1 mm; and their depths sit on the same side of the corner (both outside, both inside, or both middle). Wall ids may change on any junction edit; the pair is found again from the geometry every time.
10. **As drawn:** no post and no wall body in the corner between sill and head (the corner block of the two walls' join is cut out there); the two panes run to the line where their planes cross and meet there (mitred), the frames' heads and sills mitre, and there is no upright frame member at the corner. Plan and Elevation show the same. The walker meets what is drawn.
11. **Rules:** a rect glass or bare opening may always end exactly at a corner end: `OPENING_END_MARGIN` does not apply at that end, paired or not, so deleting one twin leaves a valid opening (drawn ordinarily, with the corner block kept). An opening whose span ends at a wall end stays at that end when the wall's length changes (dragging the corner keeps the windows on it). A **"Corner"** button on a glass or bare rect opening's card (shown when one of its wall's ends is a corner end; the nearer one if both are) extends the opening to that end and adds its twin on the neighbour with the same sill (as a world height), height, fill, style and depth side and the opening's width before it was extended (clamped to the neighbour's free span), in one undo step ("Corner window"); refused with a toast if the twin has no room. An edit to the sill or height of one applies to both while they form a corner window.

### Facade layer (track V)

12. **Wall card, per side:** "Facade: None / Louvres ↕ / Louvres ↔ / Screen / Boards", then Gap, Depth, Size, Spacing (− / + and typed), finish, and "Over openings" for louvres. Sides are named the way the card names the finish sides today.
13. **As drawn:** the layer stands `gap` in front of that face, along the face's whole length, from the wall's bottom (base) to its own top (an "Up to roof" wall: its own top in v16). *Louvres ↕*: vertical fins `size` wide and `depth` deep every `spacing`; *Louvres ↔*: horizontal fins the same way; *Boards*: horizontal boards `size` high, `depth` thick, every `spacing`; *Screen*: one panel `size` thick with round holes on a `spacing` grid (holes may be a texture with alpha test, not geometry). Members are instanced (one draw call per wall side). The layer skips the wall's openings (a clear rectangle around each opening's bounding box), except louvres with "Over openings" on. On a curved wall vertical fins stand along the arc and the other kinds follow it.
14. **Follows its wall:** hidden, locked, copied, split, healed, mirrored, repeated and deleted with it. Paint paints it like a frame. Measure hits it; Plan and Elevation draw it.
15. **Walker:** each run of the layer (between skipped openings, or the whole face with "Over openings") stops the walker as one box `gap + depth` deep from the face (a screen: `gap + size`, its panel's thickness), from the wall's bottom to its top.

### Joining shapes (track J)

16. **"Join"** on the card when two or more solid free shapes on one level are selected (none in a repeat): one undo step that gives them one fresh `join` id and the first selected shape's finish. Cut shapes are never joined (the button stays off with "Cut shapes can't be joined" as its title).
17. **Members** select together (clicking any member selects all of them), move, turn, copy, delete, hide and lock together, and draw as one manifold union with one finish (painting paints them all). Cut shapes cut the union as they cut solids. A failed union (manifold throws) draws the members apart with the red edge, as a failed cut does. Setting a member to Cut takes it out of the join. The walker and Measure use the members as they are.
18. **"Break apart"** on a joined shape's card removes the tag from every member (one undo step). Deleting members down to one drops the tag.

Decided after review (advisor, for the user): an edit that makes an end stop being a corner end (a wall deleted, a wall drawn into the corner, a heal) pulls every opening that ended there back to OPENING_END_MARGIN in the same commit; an opening within 1 mm of a wall end counts as ending exactly there (a group turn's rounding never brings the corner post back); an arch with no stored rise stays a semicircle when resized until Rise is edited; a round door in a file loads as rect; a join is identified by (id, level).

Known limits for the user's end test: a facade layer has no return round a corner, cut shapes do not cut it, and it runs past T-junctions.

### Checks for v16 (done criteria)

- An arched front door and a round window on the user-house copy; a door and a bare hole on a curved wall; a corner window made with "Corner" and then edited (sill once, both follow) and split again by deleting one; louvres on one face and boards on another; two shapes joined and broken apart.
- A v11 save loads unchanged; the seven fingerprints match (six houses and v15); a new reference house `v16` holds this version's objects and gets a baseline; checks green; a reviewer per wave.

## v17: inside the rooms, mansard and dormers (grilled with the advisor for the user, 2026-12-13; every rule here is "(advisor, for the user)")

Words: a **flat ceiling** is a ceiling at the walls' top under a pitched roof; **open** is today's look (the room open to the roof's underside). A **low wall** is lower than its level's wall height. A **mansard** roof has two slopes on every side: steep up to a **break**, shallow above it. A **dormer** is a small structure standing out of a pitched roof face, with a front window and its own roof.

### Save v13 and foundations (phase A)

1. Types: `RoofShape.ceiling?: 'flat'` (absent = open) and `RoofShape.ceilingFinish?: WallFinish`; `RoofShape.beams?: { spacing: number; size: number; finish: TrimFinish }` (absent = none); `RoofStyle` gains `'mansard'` with `RoofShape.breakHeight?: number` (metres above the wall line; absent = MANSARD_BREAK_DEFAULT); `RoofShape.pitchDegUpper?: number` (a mansard's upper pitch, 15..60, from 5 since v56 rule 17; absent = MANSARD_UPPER_DEFAULT; the lower pitch is `pitchDeg`); `Dormer { id; at: Vec2 /* plan point of the front's middle */; width; frontHeight; style: 'gable' | 'shed'; pitchDeg; windowStyle: WindowStyle; panes: Panes; finish: WallFinish; roofFinish: RoofFinish (use the roof's finish type) }` and `RoofShape.dormers?: Dormer[]`; `Wall.low?: number` (metres, LOW_WALL_MIN..level height; exclusive with `height`, `heightTo` and `toRoof`); `HouseDoc.version: 13`.
2. Constants: `LOW_WALL_MIN = 0.3`, `LOW_WALL_RAILING = 0.9` (a wall lower than this is not a wall for "Railing on free edges"), `BEAM_SPACING_DEFAULT = 0.6`, `BEAM_SIZE_DEFAULT = 0.08`, `MANSARD_PITCH_MAX = 75`, `MANSARD_LOWER_DEFAULT = 70`, `MANSARD_UPPER_DEFAULT = 20`, `MANSARD_BREAK_DEFAULT = 1.8`, `MANSARD_OVERHANG_MAX = 0.1`, `DORMER_WIDTH_DEFAULT = 1.4`, `DORMER_FRONT_DEFAULT = 1.3`.
3. Save v13: versions 1–12 load unchanged. A `low` together with height/heightTo/toRoof keeps `low` and drops the others; numbers are pulled into their limits; a bad dormer (style, sizes, or a pitch outside 5–60°) is dropped. Dormers' validity on their face is not checked on load (the roofs track's draw skips an invalid one and says so in the console). A v13 save round-trips every new field.
4. Phase A mounts three empty components in the roof card (`RoofCeilingOptions`, `MansardOptions`, `DormerOptions`) and one in the wall card (`LowWallOptions`), each in its own file, so tracks never edit the cards' shared lines.

### Inside the rooms (track I)

5. **Ceiling: Open / Flat** on a pitched roof's card. Flat: each room of the level under it whose outline lies wholly inside the roof's outline gets a ceiling at its walls' top, drawn by the per-room ceiling path (`AutoFloors` `ceilingFloor`), with the roof's `ceilingFinish` (default plaster, paintable). It hides when its roof hides or when the cutaway shows a lid; the walker never stands on it; Measure hits it. As built: drawn by its own component (`RoofCeilings`), and the paint brush does not paint it (its finish is set on the roof card).
6. **Beams** on a gable, shed or butterfly roof's card while the ceiling is Open: rafters `size` × 2·`size` deep under the underside every `spacing` across the slope, a ridge beam on gables, from gable wall to gable wall whatever the overhangs (v56; the user's yes, 2026-12-28: DECISIONS v56), each rafter stopping at the outer wall face; instanced; paintable; hidden with the roof. Not on hip, mansard or cone in v17.
7. **Niche and Shelf presets** in the shape tool only if they work by hand first (an attached cut box makes a niche in a 30 cm wall; an attached solid box makes a shelf). Niche depth is at most the wall's thickness − 5 cm. If either does not work by hand, that preset is left out and OBSTACLES says why.

### Low walls (track W)

8. **Wall card "Height"** may go below the level height to LOW_WALL_MIN, stored as `low`; above the level height it is today's `height`/`heightTo`. Lowering below any opening's head on the wall is refused with a toast.
9. **Joins:** where a low wall meets a taller one, they join up to the low top; above it the taller wall is drawn as if the low one were absent (its end or face is whole), the way a tall wall is drawn in stretches. A low wall's top is a chalk face.
10. Low walls still split rooms and still carry slabs' edges as today; a wall under LOW_WALL_RAILING is not a wall for "Railing on free edges"; the walker meets a low wall as drawn (and steps over one at most STEP_UP high); plan cut and Elevation show it as drawn.

### Mansard and dormers (track R)

11. **Mansard** (a roof style; any straight outline the hip takes): the hip's straight-skeleton faces are kept; over each face the height above its eave line at inward distance `d` is `d·tan(lower)` up to the break (`breakHeight` above the wall line), then `breakHeight + (d − breakHeight / tan(lower))·tan(upper)`. Faces are triangulated before being split at the break; the break line is a crease (`roofCreases`), so "Up to roof" walls follow it. Card: "Break" height, "Lower pitch" (up to MANSARD_PITCH_MAX), "Upper pitch". Switching to mansard pulls overhangs to at most MANSARD_OVERHANG_MAX. Fallback: rectangles only after three failed reports.
12. **Dormers:** "Add dormer" on a pitched roof's card, then a click on a roof face places one at the click (`at`); handles move it along and up the face, and size it. `roofFaceAt(doc, roof, p)` gives the plane face (and its downslope direction) under a plan point. A dormer is valid when its whole plan footprint lies in one plane face, clear of other dormers; a roof edit that breaks this removes the dormer in the same commit with a toast. Drawn: two cheeks, a front wall filled by a window of its style and panes, and its own roof (gable: two slopes at `pitchDeg` with the ridge running into the main roof; shed: one slope back into the main roof); the main roof is cut where the dormer stands (an internal cutter on its own roof only). The walker meets each dormer as its own box; `roofSurfaceAt` ignores dormers. Drawn from the view (repeats and copies show them). As built: sizes are set on the card (no size handles); a placed dormer shrinks to fit (front, then width); the main roof is cut by plan clipping of its slope polygons, not by a cut prism.

### Checks for v17 (done criteria)

- On a copy of the user's house: a flat ceiling under a pitched roof; beams on a gable; a 1.1 m low wall between two rooms (still two rooms, the full wall's end whole above it).
- A mansard on a rectangle and on an L with an "Up to roof" wall following the break; a gable and a shed dormer on a gable roof and one on a mansard face, each walked up to.
- A v12 save loads unchanged; the eight fingerprints match; a `v17` reference house gets a baseline; each changed card opened in the browser and its done-criteria pressed through real buttons; the user-house stair walk still works; a reviewer per wave (with a budget).

## v18: furniture and fixtures (grilled with the advisor for the user, 2026-12-13; every rule here is "(advisor, for the user)")

Words: a **piece** is one item of furniture or a fixture. Its **body** is its w × d × h box. A **zone** is the floor area a piece needs in front of or beside it to be used. **Tuck** pieces (chairs, bedside tables, coffee tables) may stand in other pieces' zones.

Sources for sizes: Indonesian mattress widths 90 / 120 / 160 / 180 / 200 × 200 cm (single, double, queen, king, super king; e.g. pinhome.id, ruparupa.com, IKEA Indonesia); kitchen work aisle 1.07 m and walkway 0.91 m, 0.81 m behind a seated diner (NKBA Kitchen Planning Guidelines); WC front 0.61 m minimum, centre to side 0.45 m (dimensions.com toilet clearances); basin front 0.6 m. No source was found for bed sides and wardrobe fronts: 0.6 m is assumed for both.

### Save v14 and foundations (phase A)

1. Types: `Furniture { id; levelId; kind: FurnitureKind; at: Vec2 /* plan centre of the body */; rotationDeg; mirrored?: true; width; depth; height; base?: number /* above the floor surface under its centre; absent 0 */; finish?: TrimFinish; hidden?: true; locked?: true; marks?: { kind: 'sink' | 'hob'; at: number }[] /* kitchen run only: metres from its left end */ }`; `HouseDoc.furniture: Record<Id, Furniture>`; `version: 14`; selection kind and tool id `'furniture'`. Sizes are stored on every piece (a catalogue change never redraws an old house).
2. Save v14: versions 1–13 load with `furniture: {}`. Sizes are clamped (0.05..6 m; height 0.05..3); `at` is clamped to the lot as other objects are; an unknown `kind` loads and is drawn as a plain box; a piece whose level is gone is dropped. Round-trips every field.
3. The collection reaches every per-kind site the v15 railings reach (list in the phase A brief): empty doc, clipboard copy/paste and saved parts, group move/turn/mirror (mirror flips `mirrored`), repeat (copies, step lift), level delete cascade and per-level counts, hide/lock, visibility labels, virtual/repeat keys, standing (rides on a platform), camera framing, bulldoze check. Paint ignores furniture in v18.
4. Phase A: the **kind table as data** (`furnitureKinds.ts`: per kind its label, room, default w/d/h and base, size limits, `fixed` (sizes not editable), `tuck`, `handed`); a **Furniture** tool (13th toolbar button, key F) whose catalogue panel lists the table by room and places the picked kind at the click as a plain box, without snapping; a `FurnitureLayer` drawing each piece as a plain box of its body; selection, move by drag, Delete, a card with Width / Depth / Height / Rotation fields (sizes greyed on fixed kinds). Own files, each with one owner later: the per-kind geometry (`furnitureGeometry.ts`, track C), the zones and clashes (`zones.ts` and its layer, track Z), the ghost, snaps and drag (`furniturePlace.ts`, `furnitureDrag.ts`, track P). Phase A adds the types first and follows every typecheck error (the scout's list of railings sites is the floor, not the ceiling). Its browser pass: place, select, move, copy-paste, Repeat ×3, box select, hide/lock, group turn and mirror, undo, cutaway `down`, delete level, save, reload.

### Catalogue (track C)

5. Kinds and default sizes (w × d × h, metres); sizes editable on box-like pieces, fixed on sanitaryware (WC, basin, bath, shower tray):
   - Bedroom: bed single 0.9×2.0, double 1.2×2.0, queen 1.6×2.0, king 1.8×2.0, super king 2.0×2.0 (beds 0.45 high to the mattress top, headboard 1.0); bedside table 0.45×0.4×0.5; wardrobe 1.0×0.6×2.1 (width 0.5–3.0); desk 1.2×0.6×0.75; desk chair 0.5×0.5×0.9.
   - Living: sofa 2-seat 1.6×0.9×0.85, 3-seat 2.1×0.9×0.85, L-sofa 2.6×1.6×0.85 (handed); armchair 0.85×0.85×0.85; coffee table 1.1×0.6×0.4; TV unit 1.8×0.45×0.5 (width 1.2–3.0); bookshelf 0.8×0.35×2.0 (width 0.4–3.0).
   - Dining: table 4-seat 1.2×0.8×0.75, 6-seat 1.8×0.9×0.75, round 1.0 Ø×0.75; dining chair 0.45×0.5×0.9.
   - Kitchen: run (length 0.6–6.0 × 0.6 × 0.9 top; sink and hob as marks along it); wall cabinet (its own kind: width 0.3–6.0 × 0.35 × 0.75, base 1.45); tall unit 0.6×0.6×2.1; fridge 0.7×0.7×1.9; island 1.8×0.9×0.9. Runs are straight; a corner is two runs butted.
   - Bath: WC 0.4×0.7×0.8; basin 0.6×0.45×0.85 (vanity width 0.6–1.2); bath 1.7×0.75×0.55; shower 0.9×0.9×2.0 (a 5 cm tray and a glass screen on one side, both inside the body); washing machine 0.6×0.6×0.85.
6. Track C owns geometry only. Geometry is a function of (kind, w, d, h, mirrored, marks): simple massing that reads at a glance and from above (pillows on beds, a bowl in the WC and basin, hob rings, cushions on sofas), boxes and rounded boxes/cylinders, merged into one geometry per piece and memoised by its inputs. Every part lies inside the body box. One `TrimFinish` per piece (painted / wood / metal plus colour: fabric reads as painted in a fabric colour, ceramic as painted white; no new finish kinds in v18). No new dependencies.

### Placing (track P)

7. The tool's catalogue panel lists kinds by room (Bedroom, Living, Dining, Kitchen, Bath). With a kind picked, a ghost follows the pointer on the active level's floor; a click places it. Snap: the body's back goes against the nearest straight wall face within 0.3 m (that wall's own thickness; low walls count) and the piece turns to face away from it; then a side snaps to a perpendicular wall face within 0.3 m (a bed in a corner). R / Shift+R turns the ghost or a selected piece 90°; the card's Rotation takes any angle. Dragging a placed piece uses the same snaps. Furniture is not attached: moving a wall leaves furniture where it is (a limit, in OBSTACLES). Furniture is inert outside Select and the Furniture tool.
8. The base is the floor surface under the piece's centre (platforms and sunken floors) plus `base`.

### Does the room work (track Z)

9. Each kind has zones in its own frame (front unless noted): bed 0.6 on each long side and at the foot (single: one side); wardrobe 0.6; desk 0.75 (chair); sofa and armchair 0.45; dining table 0.81 all round where chairs go; kitchen run and island 0.9; fridge and tall unit 0.9 (the NKBA walkway; 1.07 would redden most small galleys); wall cabinet none; WC 0.61 front, and 0.25 each side; basin 0.6; bath 0.7 along one long side; shower 0.7 at the open side; washing machine 0.6; bookshelf and TV unit 0.6; tuck pieces none.
10. A **Clearances** switch (off by default in every mode) shows all zones as faint floor patches; a piece's own zones always show while it is being placed or dragged. Red when: two bodies overlap in plan **and** in height (a wall cabinet over a run is not a clash); a body overlaps a wall, column or stair; a zone overlaps a wall, column, stair, another non-tuck body, (the door-passage test is in "As built" below: a body in a passage is red, a zone over one is not; passages are doors and bare holes with a sill at or below STEP_UP, not windows, opening width × 0.9 m on both sides of the wall). Not red: contact within 1 cm (snapped pieces, butted runs); a zone side flush to a wall (that side's zone is dropped); tuck pieces inside zones. The fault for a side zone is a gap over 5 cm but under the zone. Nothing is ever blocked: overlap is allowed, only shown.
11. Plan view is the model seen from above: tops read (pillows, bowls, rings); pieces are not clipped at the plan cut (PLAN_CUT_HEIGHT cuts walls only), as columns are drawn whole today. Elevation draws pieces as they are. The walker meets each body as a blocker, except pieces no higher than STEP_UP, and never stands on furniture.

### As built (advisor, for the user, 2026-12-13)

- 30 kinds; default widths the SPEC left open: kitchen run 2.4 m, wall cabinet 1.2 m. A piece's `base` is clamped to 0..3 m on load. A bad `finish` or bad `marks` are dropped on load rather than refusing the file (other bad fields refuse it, as for other collections).
- Rule 6: mirroring is done by the layer (mesh scale x −1), not by the geometry; geometry is built right-handed. One material per piece.
- Rule 7: snapping decides the facing; R / Shift+R add a remembered turn on top of it while the piece stays on the same back wall (the turned body is re-flushed); leaving that wall forgets the turn. Positive `rotationDeg` turns +x toward +z, as a group turn does. Pieces are picked by their body box (open bowls and chair legs do not let a click fall through).
- Rule 10 readings: a front/back zone is dropped only when flush against a wall; bodies whose bottom is at or above 1.2 m (a wall cabinet) do not redden zones under them; zones overlapping each other are not a fault. **Door passages (changed):** a body in a door passage is red; a zone over a passage is not (a WC still goes red when its zone meets the door's wall).
- Rule 11: the ghost shows its own zones while placing; zone patches lie 2.5 cm above the level's floor (room floors are drawn 1 cm up).

### Checks for v18 (done criteria)

- Phase A browser pass (rule 4). A v13 save loads unchanged; the nine fingerprints match; a `v18` reference house (a furnished flat: bedroom, kitchen run with marks and uppers, bathroom, dining, living) gets a baseline; the tests that pin the last reference-house key are updated (`v16House.test.ts` key list, `shapedHole.test.ts` skip list).
- In the browser: every kind placed by a real click; wall and corner snap; R turn; drag; Clearances on: a bed in a corner shows no false red, a WC facing a door within 0.6 m shows red, a wall cabinet over a run is not red, two butted runs are not red; walk into the flat and meet a bed; Plan reads the pieces.

## v19: drawing leftovers, nits and site (scoped with the advisor for the user, 2026-12-13; every rule here is "(advisor, for the user)")

Two pushes. **19a** (drawing and nits) changes no save format and leaves all ten fingerprints unchanged; it is merged and pushed first. **19b** (site, save v15) is cut from main after 19a merges.

Facts behind the scope (checked 2026-12-13): a drawn floor on the ground outside the walls already works at 0, +0.3 and −0.6 m (rooms unchanged, flush outline unchanged, the −0.6 one cuts the lot as a pit, standing reads 0.3, the walker gets its surface, save round-trips); a railing is a free polyline and draws on bare ground by real clicks; the walker's solids have flat tops only; `bulges` exist only on roofs; the Room tool (`walls/DrawTool.tsx`, kind `room`) has no R key handler; `RAILING_MAX` is 1.5 m; `FURNITURE_HEIGHT_MAX` is 3 m.

### 19a rules

1. **Rotated rooms.** The Room tool's rectangle has a turn θ. Its sides run along u = (cos θ, sin θ) and v = u turned 90°, from the press corner to the drag end projected onto u and v; the four walls keep the winding `roomSegments` gives today, whatever θ is. θ starts at 0; when the press corner snapped onto a straight wall (or its end), θ starts along that wall. R turns the rectangle being drawn by +15°, Shift+R by −15° (positive turns +x toward +z, as everywhere); θ is remembered until the tool closes. Corners snap to the grid only at θ = 0 or a multiple of 90°; otherwise the press corner snaps as today and the sizes snap to the grid step along u and v. Typed sizes: a along u, b along v. All four corners stay on the lot (the end is pulled in along u and v, never bent). The ghost and its "a × b m" label show the turned rectangle.
2. **Curve mode for walls.** The Wall tool gets an option **Curve** (off by default, remembered while the app is open). With Curve on, a drag that starts on the free end of an existing wall (an end with no other wall) lays an arc wall that leaves that end tangent to the wall it continues (the bulge `wallSmoothBends` / `smoothestBend` gives for that join, or the tangent-arc bulge computed in `walls/arc.ts`'s sign convention); a drag that starts anywhere else lays a straight wall as today. Chained drags therefore lay a smooth chain of arcs. A drag whose tangent arc would turn more than 180° lays nothing and toasts "Too sharp for a curve". Afterwards each arc is an ordinary wall (not editable as one curve: recorded limit).
3. **Nits.**
   - The Roof tool's Overhang field shows the overhang the new roof will get (0.1 m while Mansard is chosen).
   - The Niche preset (a cut) leaves "Makes: Solid" unhighlighted; the highlighted "Makes" chip always matches what the armed preset makes.
   - A dormer may be placed with its front out over the roof's overhang (between the outer wall face and the eave). Checked 2026-12-13: this already worked (tests pinned it; a real click on the cottage at z −3.30 fits). Every dormer in a saved house draws exactly as before (snapshot test).
   - A shed dormer that does not fit first tries a lower shed pitch (down to 5°) before its front height shrinks. Edit-time only.
   - Texture nits (A13): a flat roof's edge pattern runs along diagonal edges instead of stretching; wood grain on a round column runs along the column, not round it; patterns on a curved wall stretch by no more than 0.5% (today about 3%). These change UVs only; each gets a unit test on the UVs. Positions do not change (all fingerprints stay).

### 19a as built (advisor, for the user)

- A room's turn is kept across drags until the tool closes; a press on a straight wall sets it to that wall's direction (folded into [0, 90), within 1e-6° of a quarter counts as a quarter). Sides too long for the lot shorten one at a time (u, then v).
- A Curve drag's end snaps free (grid or catch), never on the Wall tool's axis or 45° rays. A semicircle is allowed; an end behind the tangent is refused.
- Clicking a Makes chip while a preset is armed disarms the preset.
- Round columns: u runs along the axis (the grain texture runs along u). The flat roof edge's u restarts at the outline's first corner (a seam may show there).
- `fitDormer` runs the shed pitch ladder at each size (about 2 ms for a shed that fits nowhere).

### 19b rules (save v15)

4. **The lot in the doc.** `lot: { w, d }`, centred on 0; each side 10–60 m; absent in an old save = 24 × 24, and every old house draws exactly as before (all fingerprints). The lot can't be made smaller than what is built, measured as the tools clamp it (wall ends and arc bounds, floor / roof / railing nodes, column, furniture and shape centres, stair footprints; no bodies, repeat copies or overhangs), rounded up to 0.5 m, with no margin (as built, advisor for the user: the +1 m margin was dropped because it made old houses built to the edge load on a bigger lot). Every place that reads `LOT_SIZE` / `LOT_HALF` / the 24 m lot today reads the doc's lot instead (clamps, snapping, catch plane, grid, lot block and its bands, pits, shadow camera, camera limits, typed sizes, Plan framing). A **Lot** card (in the Site tool, below) edits w and d with steppers and typed values. **Loading never moves an object because of the lot:** `lot` is parsed first, and a v15 file whose contents reach past its lot loads with the lot grown to fit. Files before v15 are not fitted at all: they load on 24 × 24 with exactly the old clamps (as built).
5. **Ground areas are drawn floors.** Lawn, gravel, paving, deck and water become floor finishes (water: a sunk floor with a flat water surface 5 cm below its rim; the surface is drawn only: the walker and furniture stand on the pool's bottom). The Floor tool draws them anywhere on the lot, as today. No new collection.
6. **Curved edges on drawn floors.** `FloorShape.bulges` (one per edge, same meaning and sign as `Wall.bulge` and `RoofShape.bulges`; absent in old saves = all 0). Every reader of a floor's outline goes through one helper that turns bulges into points (as roofs do); a curved edge never flushes to a wall (`flush.ts` already skips curves). Edges are bent with the same edge-drag handle roofs use. Every site that touches `roof.bulges` gets the floor's too (mirror flips the sign; adding or removing a point keeps one per edge; group move and turn; repeat; clipboard), plus the floor-only readers: `holds` in `standing.ts`, `floorUnder`, `pitsOf`, free-edge railings, rooms' floor lookups and the walker.
7. **Fences are railing kinds**: picket, slatted, solid panel, wire. Fence kinds go up to 1.8 m (a per-kind maximum; other kinds keep 1.5). Drawn with the Railing tool on bare ground.
8. **Plants are furniture kinds** in an **Outdoor** group: shrub, small tree, tree, planter. Exceptions to v18's rules, each stated: plants have no clearance zones; they do not snap to walls (they place at the pointer, R still turns); trees may be up to 8 m tall (a per-kind maximum; other kinds keep 3 m); the walker is blocked by a tree's trunk only (a 0.3 m square), by a shrub's or planter's whole body; plants have fixed colours (green foliage, brown trunk, terracotta planter) drawn as vertex colours on one material per piece, not a trim finish (the plants track owns `FurnitureMeshes.tsx` for this); plants are picked by their drawn mesh, not the body box (a tree must not take every click under its canopy); plants are left out of clashes both ways (they redden nothing and nothing reddens them).
9. **Site tool.** A toolbar button (key to be picked from free keys) whose panel holds the Lot card and quick picks that arm the Floor tool with a ground finish, the Railing tool with a fence kind, and the Furniture tool on the Outdoor group.
10. **Not building in v19:** slopes and ramps (the walker's solids have flat tops; blockers, cuts, fences, plants and the pointer plane all assume a flat top: recorded in DECISIONS, open in ROADMAP), a heightfield, sculpting, a lot-wide tilt, anything outside the lot (roads and neighbours are D).

### 19b as built (advisor, for the user)

- The floor's bend handle is in edit mode (Tab), as the roof's is; build mode keeps the side arrows at edge middles.
- A railing base past its bound loads pulled in to the bound (as height is), never refused.
- Railing points snap to the lot's edges and corners, on every level.
- A Site quick pick arms its tool: a ground finish arms the Floor tool (Water also arms height -1.2 on the ground, the rest 0), a fence kind the Railing tool, a plant the Furniture tool.
- The v19 reference house sits on a 30 x 40 lot; its flat roof has no overhang, because `freeEdgeRailings` finds no parapet edge under an overhang (a 0.2 m drop, below its minimum).

### Checks for v19

- 19a: all ten fingerprints unchanged; the four checks; a browser pass on 5202: a rotated room drawn by real drags at 15° and 30° and by R presses; a chain of three curve drags; the Overhang field under Mansard; the Niche chip; a dormer placed over the overhang on a fresh roof.
- 19b: all ten fingerprints unchanged; the reviewer on phase A (the lot touches old houses); a browser pass at 60 × 60 and 10 × 40 with a real click in a far corner of each; a pool with a curved edge; a fence; a tree the walker stops at by its trunk; save and reload.

## v20: parapet fixes, scale and touch (scoped with the advisor for the user, 2026-12-13; every rule here is "(advisor, for the user)")

### 20a: parapets

1. **A parapet stands on the slab's edge.** "Railing on free edges" on a flat roof lays its runs along the roof's drawn edge: the outline offset by each edge's overhang (`offsetOutline`), not the wall line. The drop is measured just outside that drawn edge. A roof with no overhang gives exactly what it gives today (the v15 and v19 houses' fingerprints are unchanged).
2. **A parapet follows its roof.** A railing on the roof's level whose base equals the top of a flat roof (within 1 mm) and whose every node lies on or inside that roof's drawn outline (within 1 mm; the outline with its overhangs) is that roof's parapet: one at the wall line, one set in from the edge, and one whose roof later gained an overhang all count. When the roof's top moves (its level's height, its `baseOffset`, its slab thickness), the parapet's base moves by the same amount in the same commit, as `carryStanding` carries what stands on a platform. Any other railing keeps its base. (Widened by the advisor after the first build, for the user.)
3. **Thick walls.** The drop is read just outside the slab's visible rim (the roof mesh's outline, `flatRoofOutline`, which adds the support's reach to the overhang), so a roof on walls up to 0.3 m thick finds its free edges; the parapet's nodes stay on the drawn edge of rule 1 (the v15 and v19 fingerprints hold).

### 20b: scale (measured 2026-12-13; no fix needed)

Measured on `bigHouse()` (`src/dev/bigHouse.ts`: a 60 x 60 lot, two levels of 20 rooms, 98 walls, 98 openings, 120 furniture pieces, a stair, a flat roof, 240 m of picket fence, 20 plants; save 78 KB) on the production build (`vite preview`, port 5210, Chrome, 2560 x 1353):
- load: page load event 0.11 s; parse 2 ms (node).
- in node, a commit and its undo with a scene rerender each: 18-48 ms per pair (wall thickness 43, level height 47).
- Orbit drag frame: median 5.5 ms, p95 11 ms; Plan pan: 5.5 / 6 ms; idle 5.5 ms (the display's refresh).
- 555 meshes, 19k triangles, 20 instanced.
- Edit drags, dev build (port 5202, Chrome), presses aimed through the camera and the doc checked after: a furniture drag ran at a median of 11 ms and a p95 of 17 ms per frame, with a release commit of 36 ms. A group move of everything but the four fences (Ctrl+A, `Move 240 objects`), timed as `moveGroup` plus two frames on a production build: 34-57 ms (logic 9-17 ms, first frame 18-33 ms); its undo 21-25 ms. In the dev build the same move takes 58-116 ms, mostly React's dev overhead. A scripted press never started the group drag (its drag state stayed empty), so the slide's frame times are not measured.
- The node commit figures are commit-plus-undo pairs with a scene rerender each.
- Not measured: Walk start, a junction drag, the level arrow drag, and any tablet. These numbers are from a desktop with a 180 Hz display.
All measured figures are inside the budget (load <= 3 s, commit <= 100 ms, drag frame <= 33 ms). v20 changes no code for scale; tablet speed is on the user's end list.

### 20c: touch (rules from the audit; advisor, for the user)

Scope: tablets of 768 px and wider, finger only. A finger is a pointer event with `pointerType === 'touch'`. A mouse or pen behaves exactly as before v20. No phone layout. A small store, `lastPointer`, holds the type of the last pointer pressed ('mouse' | 'pen' | 'touch'); rules 6 and 9 read it.

1. **Slop.** One helper, `clickSlop(event)`, gives 10 px for touch and 4 px for anything else. Every `CLICK_SLOP_PX` site (32 files) uses it. A double-tap counts as a double-click (railing finish, the room double-click) within DOUBLE_MS and 24 px for touch.
2. **A second finger cancels.** When a second finger lands, the first finger's gesture is cancelled as if Esc had been pressed for that gesture only: a drag returns to where it started, uncommitted, and no draft point is added. Neither release counts as a tap. Then the two fingers move the camera (rule 6).
3. **Draft buttons.** While a drawing tool is armed (floor, wall or room, roof, void, shape knife, railing, measure), the HUD shows three buttons, for mouse and touch alike:
   - **Done**: Enter.
   - **Back**: Backspace. It removes the last point.
   - **Cancel**: Esc.
   They emit the same tool keys (`emitToolKey`), so each tool keeps its own rules; a button that has nothing to do does nothing. While a group is being placed, a **Cancel** button does what Esc does there. Mouse gestures are unchanged.
4. **Sticky toggles**, shown on the selection card and the Paint tool's options:
   - **Add**: stands for Shift in `scene/group/gestures.ts` lines 170 and 229 only (add to or take from the selection). It stays on until tapped off.
   - **Pick**: stands for Alt in `features/paint/PaintTool.tsx` line 81 (pick up a finish). It turns itself off after one pick.
   No other modifier read changes: the keyboard shortcuts, Walk's key guards and the Shift steps stay as they are. Snapping already has its on-screen switch (Grid menu).
5. **Points in edit mode.** A tap on a node picks it. It is drawn as hovered and kept in its own state, not hover, since touch fires `pointerout` after `pointerup`; another tap elsewhere clears it. The Delete key, and the card's Delete, remove the picked node, as a right-click on it does with a mouse. A long-press `contextmenu` must do nothing: no right-click action, no browser menu over the canvas.
6. **Camera.** Two fingers always zoom and pan, in every view. One finger never moves the camera while any tool other than Select is armed, or when the press lands on an object or a handle. In Orbit with Select, one finger on empty ground turns the view (a touch box-select is then not available there; Add covers multi-select). In Plan and Elevation one finger on empty ground keeps the box select. three's OrbitControls reads `touches.ONE` at touch start, so the gate runs before its listener (a capturing listener, or setting `touches.ONE` per press). A test: a touch press on a handle or an object leaves the camera unmoved.
7. **Taps without hover.** A tap sets its point from `pointerdown` (no move comes first). With the Furniture tool, a group being placed (paste, duplicate, catalogue) and openings, a tap places the piece at the tapped point; a press then drag shows the ghost under the finger and places on release. Nothing is shown before the finger is down.
8. **Hit size.** While the last pointer was touch, handles, dots and the ring reach are about twice their mouse size (HANDLE_MIN_PX 16 -> 32, DOT_PX 14 -> 28, RING_REACH_PX 8 -> 16, ARROW_PX unchanged). The feel goes on the user's end list.
9. **touch-action.** The canvas's wrapper has `touch-action: none` in CSS, not only from OrbitControls' inline style (Walk mounts no controls).
10. **Walk** keeps its v13 touch stick. Its hint line reads for touch when the last pointer was a finger.
11. **Deferred, logged:** typed sizes, Shift-constrain while drawing, the fine arrow step, and title tooltips.

Tests use synthetic PointerEvents with `pointerType: 'touch'`. A made-up pointer id makes `setPointerCapture` throw (NotFoundError), so tests stub it.

### 20c as built (2026-12-13)

- `clickSlop()` takes no argument; it reads the `lastPointer` store, which a capturing `pointerdown` listener on the window sets before any other handler runs (`core/pointer.ts`).
- Draft buttons: Done, Back and Cancel are shown for wall, floor, roof, shape, railing and measure. The Room tool has none, since it draws by dragging. With the floor tool the row shows the whole time, voids included.
- **Turn** (R) is added for opening, furniture, roof, wall and room; the advisor found that R had no touch path. Copy, paste and select-all stay keyboard-only (deferred).
- Add is on the selection card, the group card and the Select hint card; Pick is in Paint. Each reads "key held or toggle on" at its own sites only.
- A finger's picked node clears when a mouse or pen presses, or when the selection moves to another object.
- One capturing `click` guard on the canvas wrapper stops a finger's click after a two-finger touch (`scene/fingerGuards.ts`), instead of patching each object's select click.
- Double-taps pair only taps on the canvas. A finger finishes a railing by `doubleTap` alone; a mouse by `detail >= 2`, as before.
- One finger turns Orbit only for a press whose target is the canvas itself.
- Known gaps, left as they are:
  - A pinch while a group is being placed moves no camera, since the placing layer takes every press; nothing is placed.
  - The finger left down after a pinch begun on empty ground in Orbit may turn the view (three's OrbitControls re-reads `touches.ONE`).
  - Typed sizes, Shift-constrain while drawing, the fine arrow step and tooltips are deferred.
- Verified by script on 5202 on the final merge (6f1e349), using synthetic touch pointer events with a click dispatched after each release. The doc was checked after each step, from a fresh reload, with Escape pressed and the tool re-armed before each step:
  - four floor taps and Done make one floor;
  - a pinch mid-draft adds no point;
  - a tap with no move before it places a furniture piece and a door;
  - one finger on empty ground in Orbit with Select turns the view;
  - one finger on a wall selects it and leaves the camera still;
  - a finger drag on a selected wall moves it, camera still;
  - Add, then two taps, selects two walls;
  - tap a floor point, then the card's Delete: one point fewer ("Delete floor point"), the floor stays;
  - finger drags with no move before the press, on a floor point, the floor height arrow, a wall's bend handle and a wall's end dot: one commit each, camera still;
  - two quick taps finish a railing;
  - a pinch spreading zooms in (14.4 m to the 6 m minimum) and a pinch squeezing zooms out (7.6 m to the 60 m maximum).
- Checked before G2 only: with the Floor tool armed one finger moves no camera; a mouse drag never turns the view by the one-finger path.
- Not verified on a real tablet: feel, speed, double-tap and long-press behaviour, iOS. These are on the user's end list.

## v21: visuals, part 1 (roadmap B; scoped with the advisor for the user, 2026-12-13; every rule here is "(advisor, for the user)")

The user tests the visuals at the end; nothing here waits on their taste. Order: foundation (21a), then materials (21b) and sun and sky (21c) side by side, then glass (21d), then light fixtures. WebGPU and raytracing are a spike on a branch, never the default on main (21e, later). Amended 2026-12-14: WebGPU is the default renderer (the user's call, SPEC v28).

### 21a: foundation

1. **Look.** A UI setting `look: 'classic' | 'new'`, default `'classic'`, read through one hook `useLook()`. It is kept in localStorage under its own key `house-builder:look` (never in the doc); `?look=new` or `?look=classic` in the URL wins for that page load. A "Look" switch in the action cluster (title "Look: Classic or New") flips it. Classic draws exactly what v20 draws: `scene.environment` stays null, the lights, materials and effects are untouched. Plan and Elevation draw Classic whatever the setting.
2. **Meter.** With `?fps` in the URL (and only then) a small fixed overlay shows the last 120 frames' render work: CPU milliseconds spent in the frame's render calls (median and p95), and GPU milliseconds from a WebGL2 timer query when `EXT_disjoint_timer_query_webgl2` is available (else "GPU n/a"), plus the GPU name from `WEBGL_debug_renderer_info` when available. The same numbers are on `window.__meter` (`{ cpu: { median, p95 }, gpu: { median, p95 } | null, frames, renderer }`) for scripted runs. Without `?fps` nothing is mounted and nothing is patched.
3. **Save v16.** `HouseDoc.version` 16. New fields, all optional on read, older files load exactly as before:
   - `Opening.glass?: Glass` (used only when `fill` is `'glass'`) and `Railing.glass?: Glass` (only when `kind` is `'glass'`). `Glass = { pattern: 'none' | 'ribs' | 'blocks' | 'hammered'; size: number; tint: 'clear' | 'grey' | 'bronze' | 'green' | 'blue'; roughness: number }`. Absent means `DEFAULT_GLASS = { pattern: 'none', size: 0.03, tint: 'clear', roughness: 0 }`, and is written absent when it equals the default. `size` (metres: the rib width or the block size) is clamped to 0.005..0.4 and `roughness` to 0..1 on read; an unknown pattern or tint fails the load, as other enums do.
   - `HouseDoc.site: Site` (always present in memory, as `lot` is; in the file absent when it equals the default), `Site = { latitude: number; north: number }`: latitude in degrees, -66..66 (clamped on read); `north` is the compass bearing, in degrees [0, 360), of true north measured clockwise from plan -z, which is screen-up in Plan. Absent means `DEFAULT_SITE = { latitude: 35, north: 0 }` (a placeholder: the user's own latitude is on their end list).
   - Panes go up to 12 across and 6 down (`PANES_ACROSS_MAX`, `PANES_DOWN_MAX`), so a glass wall can carry a mullion grid; older limits still load.
   - Light fixtures need no save field: an unknown furniture kind already loads (drawn as a plain box), so the fixtures track adds kinds without a version.
4. Nothing in 21a changes what any house draws in Classic: the eleven geometry fingerprints stay "same".

### 21p: panes that fit

P1. An opening draws at most as many panes as fit at `PANE_MIN_WIDTH = 0.07` m each: across = min(panes.across, max(1, floor(width / 0.07))), down = min(panes.down, max(1, floor(height / 0.07))). The stored panes are kept (widening the opening brings them back). The same for a dormer's window. The card's pane buttons past what fits are disabled, titled "Too narrow for more panes". Old saves never reach the cap (at most 4 across on at least 0.3 m is 0.075 m each), so the fingerprints stay "same".

### 21b: materials (New only)

B1. In New, every patterned finish kind gets a normal map made in code from its own pattern canvas: the canvas's luminance is the height (mortar, joints and gaps are darker, so lower), turned into a tangent-space normal map by a Sobel filter that wraps at the tile's edges. One normal map per (family, kind), never per colour; same repeat as the colour map; mipmaps and anisotropy 8. Plain kinds get none.
B2. Each kind has a strength (`normalScale`) and, in New, its own roughness and metalness (a table in code; first values: brick 1.0, wall stone 1.2, wall wood 0.6, wall concrete 0.25, oak 0.3, tile 0.8, floor stone 1.0, floor concrete 0.25, carpet 0.3, herringbone 0.5, lawn 0.4, gravel 0.8, paving 0.9, deck 0.7, shingle 1.0, metal roof 0.8, clay tile 1.0, membrane 0.2, trim and stair wood grain 0.3; roughness in New: tile 0.35, oak and herringbone 0.55, painted trim 0.6, metal trim and stair 0.3 with metalness 0.7, metal roof 0.35 with metalness 0.6, else as Classic). The user tunes these at the end.
B3. The shared materials stay shared: switching the look changes the cached materials in place (normal map, normal scale, roughness, metalness) and switching back restores the Classic values exactly; a material made while New is drawn is made with New's values. Thumbnails and Paint swatches stay as they are.
B4. No parallax mapping (it needs a custom shader; it waits for the WebGPU decision).

### 21c: sun and sky (New only)

C1. `sunPosition(utcMs, latitude, longitude)` returns the sun's azimuth (degrees from north, toward east) and elevation, by a published algorithm (NOAA's solar equations or NREL's SPA, simplified). Tests: NREL's SPA test case (2003-10-17 12:30:30 at UTC-7, latitude 39.742476, longitude -105.1786: zenith 50.111622, azimuth 194.340241, from NREL's spa_tester.c) within 0.5 degrees; and checks that need no recalled number: at an equinox noon the elevation is 90 minus the latitude (within 0.6), at an equinox the sun rises within 2 degrees of due east, at the June solstice noon on the Tropic of Cancer the sun is within 0.6 of overhead.
C2. The app's time is local solar time: a day of the year and an hour, in UI settings (not the doc), with longitude 0. Their defaults are the day and hour whose sun at the default site is nearest Classic's sun direction (from `SUN_AT`), within 5 degrees, so the looks compare fairly.
C3. Plan directions: the site's `north` is the bearing of true north clockwise from plan -z (screen-up in Plan), so north is (sin n, -cos n) and east is (cos n, sin n) in (x, z). The sun light and the shadows come from the computed direction.
C4. A "Sun" popover in the action cluster, shown only in New: hour (0 to 24) and day-of-year sliders, read-outs of the time and date, and the site's latitude and north as fields that commit to the doc ("Site", one undo step). Below the horizon the sun fades out and the sky and fill darken; the scene never goes fully black.
C5. In New the background is a sky drawn in code that follows the sun (three's `Sky` from `three/examples/jsm/objects/Sky.js` if it looks right under the neutral tone mapping, else a gradient with a sun glow), and the same sky with a ground colour is rendered through PMREM into `scene.environment`, rebuilt when the sun moves (at most 5 times a second). Environment light is not blocked by walls: its intensity is capped, and lower in Walk's rooms (v54: outdoors Walk has the light of the other views by day).
C6. In New the shadow camera fits the house's bounds (everything drawn, plus a margin, at least 6 m across), seen along the sun, instead of the whole lot; the map stays 2048. The soft-shadow method stays PCF unless a measured alternative is better at no more cost.
C7. Classic keeps its fixed sun, fill, lot-sized shadows and backdrop exactly.
C8. Budget: New (21b and 21c together) costs at most twice Classic's render work on the 40-room house, median and p95, measured with `?fps` on a production build.

### 21-carry: touch leftovers from v20

5. A group slide refused at the lot's edge says why, in the same message style as other refused moves.
6. The pinch click guard (`scene/fingerGuards.ts`) stops a finger's click only on the canvas: a popover that closes on an outside click still closes when a finger taps outside it.
7. A test pins handle sizes in an orthographic view (Plan and Elevation) for mouse and touch, extending `scene/selectedKinds.test.tsx`.

As built: rule 5 already held (the refusal toasts "Everything must stay on the lot"; pinned by a test and checked by a real drag); rule 6 held (pinned with a stand-in document); rule 7 was not built, since that file never checked sizes; the ortho scale is pinned in `handleLook.test.ts`. Save v16 is written through one `docText` (autosave and export), which leaves the default glass and site out; the dormer's pane steppers read the new limits.

As built, 21p/21b/21c (2026-12-13): panes are capped at 7 cm each (`panesShown`), and the card disables pane counts that do not fit ("Too narrow for more panes"); the dormer's fields take the same limit as their max. New's materials switch in place on the shared cached materials (normal maps made in code from each pattern), and facade screens are rebuilt when the drawn look changes. Accepted (advisor, for the user): New roughness and metalness also apply to painted and metal trim and metal stairs; the sky is three's `Sky` (its clouds are left at three's default); the Diorama's root group carries `userData.scenery` so the New sun's shadow fits the house only. The New shadow is refitted 250 ms after a doc change, an active-level change, a cutaway change or a camera-mode change. The default time is 24 March 14:45, 0.34 degrees from Classic's sun. The Backdrop's texture is made once per page.

### 21d: glass (advisor, for the user, 2026-12-13)

Two tracks with disjoint files: rendering (R) and the card and reference house (U). `src/features/glass/tints.ts` (`GLASS_TINT_COLOR`, `GLASS_TINT_OPACITY`) is on main already; both tracks import it and never edit it. Note a name clash: the `Look` type in `features/finishes/materials.ts` and the `look` argument of `fixedMaterial` in `OpeningMeshes.tsx` are draw options (tint, opacity, plain, ...), not the Classic/New look; the Classic/New look is `useLook()` from `core/look.ts`.

Measured before launch (production, 40-room house, one pane made transmissive, `transmissionResolutionScale` 0.5): Orbit CPU 4.45-4.9 / p95 7.7 ms, GPU 5.3 / 7.5; Walk CPU 10.9-12.4 / 17, GPU 10.3-11.2 / 15.5. Classic: Orbit CPU 2.7-3.2 / 4.4-5.3, GPU 4.5 / 5.8; Walk CPU 6.6 / 11.4, GPU 6.0 / 9.7. Inside twice Classic (Walk GPU closest to the line).

R1. Classic draws every glass exactly as v20: each site keeps its current material object, and when the drawn look (`useLook()`, so Plan and Elevation are Classic even with New chosen) is Classic it uses that same object (tested by identity per site, including the three that are module constants today). A glass site drawn with non-default draw options (a ghost tint, a fade, plain) keeps the Classic material in New too.
R2. In New every glass site draws `glassMaterial(glass)` from `src/features/glass/glassMaterial.ts`, shared per glass value (the same object for equal glass). Sites and their glass: openings (`OpeningMeshes` `fixedMaterial('glass')`, which covers rect, shaped, corner and bent glass) use `glassOf(opening)`; placed railings (`features/railings/RailingMeshes.tsx`) use the railing's glass; void and stair railings (`features/voids/RailingMeshes.tsx`) and dormer windows (`features/roofs/RoofDormers.tsx`) use `DEFAULT_GLASS`; the shower screen in `features/furniture` uses `DEFAULT_GLASS` if it draws with a transparent glass material (the worker checks; if it uses a finish, it is left alone). The placing ghost (`OpeningGhost`) is unchanged. Glass casts no shadow, as now.
R3. The clear path: pattern `none` and roughness at most 0.3. `MeshPhysicalMaterial` { color: tint colour, metalness 0, roughness max(0.05, roughness), ior 1.5, transmission 0, transparent true, opacity: tint opacity, depthWrite false }. It reflects `scene.environment` (New's sky). Water and other transparent things behind it still show through it.
R4. The transmissive path: a pattern, or roughness above 0.3. `MeshPhysicalMaterial` { transmission 1, thickness from one table per pattern (none 0.01, ribs 0.03, blocks 0.08, hammered 0.02), ior 1.5, color: tint colour, metalness 0, roughness max(0.05, roughness), transparent false, normalMap: the pattern's (none for `none`), normalScale per pattern }. Known limit (three's transmission pass draws only the background and opaque objects): water and clear glass behind a patterned or frosted pane are not seen through it; this stays on the user's end list (advisor: no change to water).
R5. Patterns are height fields drawn in code on a 256 px wrapping tile, turned into normal maps by `heightToNormals` (`features/finishes/normalMaps.ts`, orientation checked): ribs, one vertical rounded rib per tile; blocks, one square block per tile with a recessed 8% border and a slight pillow; hammered, smooth round dimples (jittered, wrapping). One tile covers `glass.size` metres: glass UVs are in metres (`metricUVs` for boxes; the worker checks shaped, corner and bent glass and the railings and makes their UVs metric if they are not), so `repeat = 1 / size`. Textures are made once per pattern; materials share them (clone per repeat value if needed; clones share the image source).
R6. `gl.transmissionResolutionScale = 0.5`, set once in `src/scene/Scene.tsx` (the Canvas `onCreated`). Classic has no transmissive material, so it is unaffected.
R7. Nothing grows: switching looks or editing glass back and forth does not add materials or textures beyond one per distinct glass value and one per pattern.
R8. Budget (C8): on a house with no patterned or rough pane, New's draw calls equal those before 21d. Measured on the 40-room house with one pane given a pattern (the transmission pass redraws every opaque object, so its cost scales with the house), Orbit and Walk, against twice Classic.
R9. Checked at verification: clear glass at opacity 0.18 facing the sky visibly changes when `scene.environment` is removed (else raise the opacity table); a straight edge seen through ribs visibly breaks; the Classic pixel guard includes `v15` (glass railings).

U1. The selected opening's card, when its fill is glass: a "Glass" group with Pattern (None, Ribs, Blocks, Hammered), Size in cm (0.5 to 40, shown only with a pattern), Tint (Clear, Grey, Bronze, Green, Blue, each with a swatch of `GLASS_TINT_COLOR`), and Frosted (0 to 1, step 0.05, the roughness). Each change is one undo step ("Glass"). The placing card has no glass group (the placing spec has no glass; a placed opening starts at `DEFAULT_GLASS`).
U2. The selected railing's card, when its kind is glass: the same group, one undo step each.
U2b. Glass survives edits: a preset change, a fill change away from glass and back, a resize, copy and paste, duplicate, mirror and repeat all keep the opening's or railing's glass (tests for each).
U3. Several selected openings or railings: the group shows when all are glass; a change applies to all in one step. (If the card has no multi-selection path today, the group shows for one selection only, and the report says so.)
As built, 21d (2026-12-13): every glass site draws `glassMaterial` in New and the v20 object in Classic (Plan and Elevation included); an invalid (red) opening keeps the Classic red glass. Glass UVs are laid upright in metres by `glassUVs` in both looks (UVs only, positions untouched); bent glass already was. Pattern textures are computed from numbers, so they are real in node tests too. The shower screen draws in its finish and is left alone. The card's Glass group is for one selection only (no multi-selection card exists; U3 not built). A pasted lone glass window holds its glass for the opening-tool session, like flip and depth, and lets go on leaving the tool, on any copy, or on a preset pick; pasted glass is read through the save reader (clamped; an unknown pattern refuses the paste). One helper reads an item's glass: `glassOfItem` in `features/glass/glassModel.ts`. Accepted (advisor, for the user): U3 not built, `glassUVs` in both looks, real pattern textures in tests, the shower screen left alone, the clipboard fix in core.

U4. Reference house `v21` (last in `referenceHouses`, so older ids stay): one storey; a glass-block wall (blocks, 0.19 m, clear) with plants behind it (seen through it from the street); a bronze-tinted clear glass wall with a 6 x 3 mullion grid with the pond behind it (clear glass shows water); a ribbed window (ribs, 0.02 m); a frosted window (roughness 0.6); a raised deck with a hammered glass railing. Older reference houses do not change (fingerprints "same").

### 21f: light fixtures (advisor, for the user, 2026-12-13)

Measured first (dev, 40-room house, New): 8 or 16 unshadowed point lights cost nothing measurable per frame (CPU 3.4-3.6 ms, GPU 4.4-4.7 against 3.4 / 4.4 without); changing the NUMBER of lights recompiles every material (680 ms for 8, 1,110 ms for 16); changing only intensities costs 14 ms. Hence one fixed pool.

L1. Five furniture kinds in a new catalogue group "Lighting": `ceiling-light` (0.3 x 0.3 x 0.08 m), `pendant` (0.35 x 0.35 x 0.6, the drop included), `wall-light` (0.15 wide, 0.12 deep, 0.25 tall, base 1.8, against a wall as the wall cabinet is), `floor-lamp` (0.4 x 0.4 x 1.6), `table-lamp` (0.3 x 0.3 x 0.5, base 0.75, tuck). No save field and no version change: the save reader already reads any kind name; older builds read these as unknown kinds, as they read any new kind.
L2. Ceiling kinds (`ceiling-light`, `pendant`) hang from the level: their bottom is at the level's height minus their own height, worked out when drawn (in `furnitureLift`), never stored, so they follow a level-height change. The card hides their base.
L3. Ceiling and wall kinds have no clearance zone and do not block the walker. Floor and table lamps follow the existing rules (table lamp is tuck).
L4. Classic draws every fixture body in its finish: no glow, no light.
L5. New: the shade, lens or bulb part glows (warm emissive) and the house's fixtures light the scene through ONE pool of `LIGHT_POOL = 8` point lights (warm #ffd2a0, decay 2, distance 6 m, no shadows), mounted once with New's lighting at scene level (never inside a furniture or level group), always `visible`; a pool light with no fixture has intensity 0. The pool never changes size, so no material recompiles when fixtures are added, removed, hidden or shown, or when the level or cutaway changes.
L6. Assignment: the shown fixtures (not hidden, on a shown level, not cut away) nearest the orbit target (in Walk: the walker) get the pool lights, re-ranked at most every 250 ms, with hysteresis (a lit fixture keeps its light unless another is at least 1 m nearer). Fixtures beyond the pool still glow. Each kind has one intensity in a table, set so one ceiling light visibly lights its room at midnight and does not blow out in the afternoon (the orchestrator tunes it by looking).
L7. Always on in New (no switch). Light through walls (no shadows) is bounded by the 6 m distance and goes on the user's end list.
L8. Plan and Elevation draw Classic (no pool).
As built, 21f (2026-12-13): the lit part is the second group of the fixture's one geometry (`Massing.lit`); New draws it with one shared warm material, Classic draws the whole mesh in its finish. Kinds without a lit part build exactly as before (fingerprints unchanged). `shownFixtures` uses the furniture layer's own rule (not hidden, level not above the active one). Ceiling and wall kinds are left out of clashes both ways. Ceiling kinds do not snap to walls; the wall light snaps as the wall cabinet does. Fixtures default to painted white. The cutaway never hides furniture, so it does not change which fixtures are lit. Intensities tuned by looking: ceiling 9, pendant 7.5, wall 4.5, floor lamp 6, table lamp 3.6. Accepted (advisor, for the user): the clash skip, no wall snap for ceiling kinds, the geometry group, painted white, the cutaway rule.

L9. Reference house `v21-lights`, added last: a two-room house with one of each kind (pendant over a dining table, ceiling light, wall light, floor lamp, table lamp on a bedside table). The older reference houses do not change.

## v22: presenting the work (ROADMAP C), decided 2026-12-13 (advisor, for the user)

Three tracks: 22a projects (first and alone: it is the only one that can lose a house), 22b room names, areas and dimensions (the only save change), 22c reference image.

### 22a: several projects
P1. The house under `house-builder:doc` is project 1 and STAYS at that key (no copy, no move): the previous build must still read it. New projects live under `house-builder:doc:<id>`; a small index under `house-builder:projects` lists `{ id, name, key, changed }` in order. Project 1's key is `house-builder:doc`.
P2. Startup never writes a default house over an existing key. A missing or unreadable index is rebuilt from the keys present (project 1 from `house-builder:doc` when it exists, named "My house"); an unreadable house text goes to the existing unreadable-copy path, never overwritten.
P3. Each tab holds its own open project id (memory plus `sessionStorage`, so a reload reopens the same project in that tab). Saving always writes to the key of the project this tab opened, never a shared "active" key. A new tab opens the most recently changed project.
P4. A Projects menu in the action cluster: the list (name, last changed), open, New (empty lot), Rename, Duplicate, Delete (a confirm that names the project; the last project cannot be deleted). Opening another project flushes the pending autosave first, then loads, and clears undo.
P5. Import opens the file as a NEW project (named from the file name) and leaves the current one untouched. Export is unchanged.
P6. A full or blocked storage shows a message and leaves the house on screen and the stored copies intact. `?ref=` mode has no menu and writes nothing.

### As built, 22a (2026-12-13)
- Startup writes nothing, not even a rebuilt index (it is stored by the next list change or save). New projects write their key at once; project 1 on a first run is still written by its first autosave.
- A switch (Open, New, Import, Delete of the open one, Duplicate of the open one) is refused while a save has failed ("Not switched: this project could not be saved. Export it first."); the house stays on screen and the next change or flush retries.
- An index from a newer build (version > 1) is read for the rows this build understands and never written.
- An unreadable house keeps every copy: a second, different unreadable text goes beside the first under `<copy key>:<time>`. If no copy can be stored, saving is held for that project (switching refused, delete allowed).
- Delete checks the confirmed name and the last-project rule before switching.

### 22b: room names, areas, dimensions
N1. A room name is a separate record pinned by a point (like RoomFinish, but naming never creates or pins a finish): `RoomLabel { id, levelId, at, name }`, save version +1; older saves load with none.
N2. Area: the floor inside the wall faces, m^2 to one decimal. Name over area at the room's centre, Plan only.
N3. Dimensions: a switch (off by default), Plan only: two chains per side of the active level's outline, overall and corner to corner.
N4. Not built: opening chains, kept measurements.

### As built, 22b (2026-12-13)
- Save v17: `roomLabels`, read leniently (a bad label is dropped, never refuses the house). The name field is at the top of the room card; Enter or leaving the field commits one undo step; Escape restores.
- Areas are measured on each wall's own face (thickness and offset), so a nested room's floor is inside its outer room's area. Text is DOM (drei Html), Plan only, at the label point or the room's centre.
- Dimensions: measured on the outer boundary moved onto the outer wall faces; corners are turns over 10 degrees. Both chains are drawn even when equal (a plain rectangle shows each length twice). The switch sits after Clearances, Plan only, never saved.
- Not carried: names do not follow copy/paste or group moves; deleting a level leaves its labels until the next load.

### 22c: reference image
I1. One PNG or JPG per level, Plan only, under everything; opacity, move, turn, lock, hide; scaled by two clicked points and a typed distance.
I2. Stored in IndexedDB keyed by project and level, never in the house file (no save change; exports carry no image). Downscaled to 4096 px; the texture is disposed on change and on project switch.

### As built, 22c (2026-12-13)
- An "Image" button after Dimensions (Plan only, a project open) with Choose image, Opacity, X, Z, Turn, Lock, Hide, Set scale, Remove. The picture lies 0.03 m over the level's base: over room floors (so a closed room never hides it), under outlines and everything standing. Placement changes are stored 300 ms after the last one.
- Set scale takes the next two ground clicks; since v22d they are exclusive (the active tool does not get them). A click that lands on the house with the Select tool selects it instead of counting as a point (end list).
- Deleting a project deletes its images; Duplicate does not copy them; Remove has no confirm.

Not built (end list): print or PDF, scale bar, north arrow.

## v23: neighbourhood challenge (ROADMAP D), decided 2026-12-13 (advisor, for the user)

The house can stand in a generated street: roads past the lot, plain clay neighbours around it, and the sun's and wind's directions drawn on the site. Nothing of the street is stored as geometry; it is derived from a few numbers on the site.

Facts the design rests on (scouted 2026-12-13): the ground (Diorama), grid, orbit target clamp, orbit max distance and Plan zoom are all sized from the lot; the far plane is 250 m; the shadow box fits every visible mesh under the scene's content group except `userData.scenery`; ground clicks fire only over the lot; the sun already takes a day of the year and an hour (`core/sunSettings.ts`).

### 23a: the context (types, save, generator, site card)
X1. `Site.context?: { streets: StreetSide[]; seed: number; wind: number }`. `StreetSide` is `'top' | 'right' | 'bottom' | 'left'`, the lot sides as seen in Plan (-z, +x, +z, -x), never compass names; one or two sides; two ADJACENT sides make a corner (junction); two opposite sides are allowed (a through lot). `wind` is a TRUE COMPASS bearing in degrees [0, 360), the direction the wind comes FROM; it is converted to the plan at draw time as the sun is (plan bearing = site.north + compass bearing, `core/sun.ts` sunDirection), so turning north turns the wind with the sun. Save v18; older saves load with no context; an invalid context is dropped (never refuses the house).
X2. `streetContext(doc) -> { roads: Road[]; neighbours: Neighbour[]; extent: Box }`, pure and deterministic from (lot, context): each street side gets a road 8 m wide (6 m carriageway + 1 m pavement on each side) running along that lot side, starting 0 m from the lot edge, as long as the context extent; across a road, and on the non-street sides, a row of neighbour lots the same depth as ours (clamped 12..30 m), widths seeded 10..18 m, each with one neighbour house: a box set back 3..6 m from its street, footprint 40..70 percent of its lot, one or two storeys of 3 m, a flat or gable roof (seeded). Neighbours never overlap our lot, a road or each other (rows on adjacent sides share the corner squares). Extent: the lot grown by 34 m each side, clamped so the whole context fits 120 m x 120 m.
X3. The Site card (where latitude and north are set) gets: a "Street" row (none, or which sides: four toggles with the adjacent/opposite rule), a "Shuffle" button (new seed), and "Wind from" (eight compass buttons N..NW, stored as the compass bearing). One undo step per change.

### As built, 23a (2026-12-13)
- Save v18. The Street and Wind rows are in the Site tool's card (latitude and north stay in the Sun popover). Wind shows only with a context.
- `streetContext(lot, context)`; `contextExtent`; corner squares belong to the top and bottom rows. A house's footprint is aimed at 40-70 percent of its lot (shallow lots can come in lower); a row's last lot may be 8-10 m wide.
- A challenge is any project with a context; nothing else is saved (advisor, for the user). Clear the lot will keep the context (23c).

### 23b: the street in the scene
S1. With a context: the ground (Diorama style) extends under the whole extent; roads are a flat asphalt-grey strip with pale pavements; neighbours are drawn in ONE clay material as ONE merged mesh (rebuilt only when the context changes). Without a context the scene is unchanged (pixels and fingerprints).
S2. Neighbours and roads are not selectable, not snapped to, not in rooms, areas, dimensions, clashes or the walker, and marked `userData.scenery` so the shadow box stays fitted to the house. They still cast shadows where the box reaches (end list if they need more).
S3. With a context the orbit max distance, the target clamp and Plan's widest view use the extent instead of the lot, so the street can be seen; the perspective camera's far plane grows with a context (as built 23b). Today's formulas fed a 120 m extent would give an orbit distance of 300 m (past the far plane) and a Plan width of 600 m, so with a context: orbit max distance = min(180, 60 x extentSpan / 24), the target clamp is the extent, Plan's widest view = 1.2 x extentSpan. Without a context nothing changes.

### 23c: sun and wind on the site, and the challenge start
D1. In Plan, with a site, a site diagram around the lot: the sunrise and sunset bearings at the June solstice, the equinox and the December solstice for the site's latitude (three pairs of short rays from the lot edge, labelled), a north arrow, and, with a context, the wind arrow. Computed from the existing sun code; drawn only in Plan; a "Site diagram" switch next to Dimensions, off by default.
D2. The Projects menu gets "New challenge": a new project with a seeded street (one or two sides), a seeded wind and the default latitude, opened in this tab, and a short brief card (lot size, street sides, sun and wind facts, "keep it simple: plain forms that fit the street") that can be closed and reopened from the Site card. No scoring.
D3. A reference house `v23-street` (a small house on a corner lot with a context) is added to the reference set.

### As built, 23b and 23c (2026-12-13)
- 23b: `src/features/street/` draws the ground round the lot (the Diorama's bands), roads with 1 m pavements and ONE merged clay mesh for every neighbour (7 draw calls whatever the count); all `userData.scenery`, never picked. Elevation hides the neighbours (they would stand between its camera and the house; advisor, for the user).
- Camera with a context: orbit max = min(180, 60 x extentSpan / 24), which is 180 for every real lot; the target clamp is the extent; the perspective camera's far plane = max(250, max distance + the extent's diagonal + 20) (330 m on the default lot, 370 m at most), set only when it changes, in Orbit and Walk (advisor, for the user: at 250 the far corner was clipped with the target on a corner). Plan's widest width = max(the lot's own widest, 1.2 x extentSpan x max(1, pane width / height)), so the whole street fits on a landscape pane and Plan never shows less than without a street (a 60 m lot keeps 300 m; advisor, for the user). Without a context every number is as before.
- 23c: the switch is "Sun & wind", after Image, Plan only (advisor, for the user; "Site" is the tool's name). Sun rays: the June solstice (day 172), the equinox (day 80, used for March and September) and the December solstice (day 355), true compass. Challenges are numbered among themselves ("Challenge 1", ...). The brief card shows only on a project with a context. Clear the lot keeps the context (latitude and north still reset, as before). `v23-street` is a reference house in `referenceHouses.ts` only (no JSON, so `?ref=v23-street` loads nothing).

Not built (end list): scoring, a clay view of the user's own house, hand-edited neighbours, the walker colliding with neighbours, wind simulation, slopes, a season control for the live sun.

## v24: what the Optical Glass House needs (reference build), decided 2026-12-13 (advisor, for the user)
The user asked (2026-12-13): where the builder cannot draw the Optical Glass House exactly as its facts and drawings show, add that to the tool. Facts, measurements and the coordinate table: `reference/optical-glass-house.md`. A trial house (not committed) showed what already works: the court open to the sky (a void on the top level), lawn as a drawn floor upstairs, the U stair rising 3.5 m in the stair hall, a 5 m double door for the garage. Three things do not, and become v24:

### 24a: the save (types, reader, shared constants), alone and first
Merged to a `v24` branch, not main: 24b, 24c and 24d fork from it; main is pushed once all three are in. 24a holds every shared edit (save.ts, types.ts, the new constants: HANG_HEIGHT, block limits, the glass finish entry) so the three pieces touch disjoint files. One version bump (save v19) for all three:
- `Glass.block?: { w: number; h: number; joint: number }` (metres; w and h 0.02..0.4, joint 0..0.02). Absent: the square `size` tile as today.
- Floor finish kind `'glass'` (drawn floors only; the room card and the brush do not offer it).
- The wall bottom limit: rule H2 below.
Old saves load unchanged; a doc using none of the three saves to the same text apart from the version.

### 24b: glass blocks with a rectangular face
G1. With `glass.block`, the pattern is a stack-bond grid: blocks w across and h high, joints `joint` wide, the vertical joints lined up (as the house's section C detail: 235 x 50 mm, 6 mm joints). The New look draws the grid as the blocks' normal map; the Classic look does not change (v21 rule 1; advisor, for the user: blocks show only in the New look, on the end list). G2. The glass card (pattern Blocks) gets Width, Height and Joint fields in millimetres beside today's Size; editing any of them sets `block`. G3. Walls without `block` draw exactly as today.

### 24c: a wall that hangs (raised bottom), designed by the senior agent, decided (advisor, for the user)
H1. Limit: a wall's `base` is 0 to (its level's height - 0.3), step 0.05. Columns, stairs, floors and repeat "Up" keep 1.2. `wallBaseMax(doc, wall)` in levels.ts; `clampBase(base, max)`; the wall card's "Stands at" takes that max, the column card keeps 1.2. "A wall needs height" (bottom at or above top) stays.
H2. Reader (24a): for every save version, a wall base above its level's bound is pulled in to the bound (as railings are); a negative base is still refused. Column and stair bases unchanged.
H3. `HANG_HEIGHT = WALKER_HEIGHT` (1.8). `hangsOver(doc, wall, levelId)`: (world bottom of the wall) - (base of levelId) >= 1.8. No wall saved today hangs (all bottoms <= 1.2).
H4. Walker: passes under any wall whose bottom is >= 1.8 above its feet (already true in walker.ts; pin it with a test).
H5. Rooms: a wall bounds no room on a level it hangs over; on levels it rises into (heightTo) it bounds rooms as today. The filter goes in `useRooms.onLevel` and `dimensions.outerFaces`, before the cache key, never inside `wallsOnLevel` (joining, splitting and snapping keep every wall).
H6. Plan: a wall that hangs over the active level draws no body and no section, but a dashed outline of its footprint (drei `Line` dashed, depthTest off), plus a pick-only footprint for Select so drawing tools still reach the ground under it. Orbit, cutaway and Elevation unchanged.
H7. Openings: sill measured from the wall's bottom (v13 rule 11). A door in a hanging wall is allowed and is never a doorway.
H8. Floor and ceiling under it: nothing new (ground floor only where other walls close a room; overhead is the upper slab where the wall bounds a room there).
H9. `outsideSide` for a wall that bounds no room on its own level uses the first level it rises into where it does bound one.
H10. `heightProblem` counts opening heads from the bottom and refuses a top at or below the bottom ("A wall needs height"). Behaviour change for raised platform walls with openings (a bug fix); noted in OBSTACLES.
H11. A level height or stack change that would leave a wall base above its new bound is refused ("A wall on X hangs at N m; lower it first"); a wall pasted onto another level has its base pulled in to that level's bound.
H12. Clashes: a hanging wall is an obstacle only to furniture whose top passes its bottom; never in clearance zones.
H13. A house with no hanging wall saves the same text apart from the version and draws exactly as before.
H14. Out of 24c: two walls on one line on one level stay forbidden (the garage door sits at x = 22.0, behind the screen).
Tests (the done-criteria): save (v19 reads 2.3 on a 3.3 m level; 3.05 pulled to 3.0; column 1.3 refused; no-hang house same text); standing clamps; `hangsOver` at 1.2 / 1.8 / the screen on upper levels; rooms leave the screen out on the ground and the first-floor court still closes; walker volumes start at 2.3 and a step across passes (1.5 m bottom: stopped); Plan dashed outline, Select picks it, drawing reaches the ground through it; `heightProblem`; level edit refused and paste pulls in; clashes; `outsideSide(screen)` = street side; the whole suite and the reference fingerprints green.
End list: a wall's underside defaults to chalk, so the glass screen's bottom face shows white.

### 24d: a clear glass floor
F1. Finish `glass` on a drawn floor: transparent like water (clear, light passes for the eye), thin (the slab's 0.2 m drawn as glass), walkable. F2. Offered in the Floor tool's tiles on every level. F3. A drawn glass floor over a void shows the level below through it.

### As built, 24a-24d (2026-12-13)
- 24a: save v19. `Glass.block {w,h,joint}` (0.02-0.4 m, joint 0-0.02, read from v19), floor finish `glass` (drawn floors only, from v19), a wall base pulled in to `wallBaseMax` = level height - 0.3 for every version (columns and stairs keep 1.2). Old saves give the same text apart from the version.
- 24b: `blocksRect` / `blockTexture` draw a stack-bond grid w x h with joint, New look only; textures keyed by joint shares (3 decimals) and the tile's shape; the glass card has Square / Rectangular with Width, Height, Joint in mm.
- 24c: `hangsOver` (1.8 m), rooms and dimensions leave a hanging wall out on the level it hangs over, Plan draws it as a dashed footprint with a Select-only pick shape, the walker passes under, clashes and `heightProblem` as H10-H12, level edits refused and paste pulls in. `outsideSide` also looks at the levels a tall wall rises into.
- 24d: one shared glass floor material (#cfe6e2, opacity 0.3, no shadows, drawn after opaque things) on drawn floors, platforms and ground floors; a Glass group in the Floor tool and the selected floor's card. A walker now stands on a drawn upper floor laid over a void, as it is drawn.
- Checked on merged v24: 4641 tests; the 13 reference fingerprints and the user's house (67890ad/257) match main; Classic Orbit and Plan pixels and New-look Orbit pixels match main (no grid cell over 8); saved text of six files differs only in the version; production build imports the hanging-screen house with no error.

### 24e: the Optical Glass House (reference house `optical-glass`, added last; also `reference/optical-glass.json`)
Built from the coordinate table: levels 3.3 / 3.3 / 3.9 m (floors at 0, 3.5, 7.0; stack top 10.9 = the screen's top); the screen a ground wall with its bottom at 2.3 m and `heightTo` the top level (8.6 x 8.6 m of 235 x 50 mm blocks); the court at the first floor open above through a void on the top level, its lawn set as the court room's finish in the file (a drawn floor is not cut by a void, so a lawn drawn across the court would close the skylight); the water-basin skylight a void in the court's slab with a drawn glass floor over it; the garage door a 5.4 m double door in the car-room wall at x = 22.0, behind the screen; the inner glass-block wall by the stair; U stairs; lift as a walled shaft; no level between floors: ArchDaily's large section shows three clean storeys, and the "rest room" read from Dezeen's small section is the WC beside the lift on the first floor (in the coordinate table). Lot 23.5 x 10.5, north about 339 (approximate: the two drawings disagree by 21 degrees).
Not modelled: the curtain, the lift car, the water, the trees' exact shapes; slabs are always 0.2 m, so the deep garden floor and the 2.3 m ceiling under it are not exact.

## Out of scope (v9+)

The order of what comes next is in `ROADMAP.md` (2026-12-08).

Steps onto platforms, walls on platforms, hip roofs, curved edges on drawn floors, roofs linked to their walls, curved doors and curved bare holes, a different pitch per part of a cone, Bézier walls, rotated rectangles from the Room tool, inserting nodes on an edge, furniture, characters, money.

### As built, 24e (2026-12-13)
- `optical-glass` is the last reference house, also `reference/optical-glass.json` (save v19). Lot 23.5 x 10.5, levels 3.3/3.3/3.9 (floors at 0, 3.5, 7.0), 96 walls, 28 room names, interior area 364.2 m² (ground 163.0, level 1 108.3, level 2 92.9; courts, gardens and lift shaft left out; published 363.5-385).
- The screen is one ground wall, base 2.3, top 10.9, with one 8.6 x 8.6 block-glass opening (235 x 50, 6 mm joint). The level-1 court is a lawn room bounded by it; the skylight is a void with a glass drawn floor; the level-2 court is a void; the garage door is 5.4 x 2.2.
- Deviations: both U stairs are stacked in the stair hall at 0.9 m wide, with both ends facing east and at least 0.6 m clear; the ground store stands under the ground stair's flights as low walls (1.5 m under the landing, 1.9 m under the second flight, full height on x = 9.15 from z 2.0), with its door from the corridor and 'Store' named (v25 D3); the ground stair has its railing again, and V25 leaves out the stretch under the level-1 stair's foot; one name per room, so unwalled spaces are merged; outer walls centred on the outer faces (rooms up to 0.2 m larger); roof slab 0.1 to keep the top at 11.0; no parapet (a railing is at least 0.3 m); generic trees for the maples and olive; the curtain line is a wall with one 8.7 x 3.0 bare opening.
- Checked (v25f): 4792 tests, typecheck, lint and build pass; the house was not opened in the browser in this pass.

## v25: the Walk and stair gaps (2026-12-13)

Closes the five gaps found on the Optical Glass House (OBSTACLES, "Walk gaps"). Rules V1-V24 below; evidence and probes are in the design note (orchestrator scratchpad, design-v25.md, written by a senior agent and reviewed by the advisor).

Decided (advisor, for the user): D1 clear depth 0.6 m, a warning only; D2 split-house's "No floor" top warning stands; D3 the Optical Glass House store comes back as low walls under the flight (its fingerprint and JSON change on purpose; going stays 0.28, the ground stair keeps no railing); D4 walls with tops that follow the flight and D5 a wall-tool check against stairs are not in v25; D6 minimum going 0.23; D7 an absent `glazing` keeps today's behaviour except blocks glass, which is fixed.

Added by the advisor: the stair plan takes the going as a required input (so the type checker finds every call site); one walker test climbs every stair of all reference houses with solid railings; the Optical Glass House test calls the shared clearance rule (`stairEndWarnings`) and the house gives no warning.

## Gap 1: void and stair-hole railings stop the walker (walk piece)

- V1. The walker meets every railing the screen draws round a hole, exactly as drawn:
  - a void railing: `voidRuns(doc, v)` for every void of `houseView(doc)` that is not hidden and stands on a known level. Repeat copies count, because `StoredVoids` draws `useView` voids.
  - a stair-hole railing: `stairRuns(doc, s)` for every *stored* stair that is not hidden, has `railing`, and `reachesAbove`. This is `StairRailingMount`'s condition, so repeat copies have none.
- V2. Each run is a body `RAIL_WIDTH` (0.05) wide, centred on the run. It stands from the floor of its level (the void's level; for a stair, the level above) to `RAILING_HEIGHT` (1.0) above it. Cut shapes do not cut it, since the meshes are not cut.
- V3. Edge cases:
  - No runs, or the railing switched off, adds nothing.
  - The arrival edge has no run (v12 rule 8), so a walker steps off the stair as before.
  - A walker on the level below never meets a railing, because of its height range.
  - A hidden wall still shapes the runs, as `voidRuns` does on screen.
- V4. Nothing else changes: geometry, pixels and saves stay the same. The v14 stair walk (porch → glass → stair → up → down → out) and every reference stair climb, up and down, still pass.

Tests (`src/scene/walk/holeRailing.test.ts`):
- the walker is stopped at the open edges of a void with a railing on level 1, and walks into the void with `railing: false`;
- it stops at a stair-hole railing upstairs and leaves by the arrival edge;
- a hidden void or stair puts no body there;
- a repeat copy of a void stops it, but a repeat copy of a stair does not;
- climbing cottage, v15 and the OGH stairs ends at the floor above with railings on.

### Gap 2: fixed glass (foundation for the predicate, walk piece, card piece)

Decision: **an opening field `Opening.glazing?: 'fixed' | 'sliding'`**.
- When absent, glass behaves as today: a sliding door at floor height, **except glass with the `blocks` pattern, which is fixed**.
- It is an enum, not a boolean. `false` is never stored in this codebase, so a boolean could not override the blocks default. `'sliding'` can.
- Why this default:
  - Old saves keep their text: the reader writes no default.
  - The `glassWall` preset and the user's house (whose only way in was floor-height glass, set with the user 2026-12-12) still walk through.
  - Glass blocks are the one case that is clearly wrong: blocks never slide.
  - The user's house most likely has no block glass. Patterns arrived with save v16 (v21, 2026-12-13), after that house's entrance was settled. **Unverified**: I could not open the user's house in the browser.

Rules:
- V5. One pure predicate `glassFixed(opening)` in `src/core/openingShape.ts`, next to `springing`. It returns true when `fill === 'glass'` and either `glazing === 'fixed'`, or glazing is absent and `(glass ?? DEFAULT_GLASS).pattern === 'blocks'`.
- V6. `doorwayOf` returns null when `glassFixed`. Doors, double doors and bare holes ignore `glazing`: it is kept but unused, as `leaf` is.
- V7. Corner windows follow from V6. With either half fixed the corner stays closed (`throughCorners` already needs both halves to be doorways).
- V8. Furniture clashes stay as they are. `isPassage` (`clashes.ts:136`) already leaves out all glass, so a sliding glass door gets no passage zone. That is noted, not changed.
- V9. Card: the selected opening card gets a group "Opens" with **Sliding | Fixed**.
  - It shows only when `fill === 'glass'` and `sill <= STEP_UP`.
  - The highlighted button follows `glassFixed`.
  - A click stores the chosen value. Choosing the value the default already gives deletes the field instead, so old text stays the same.
  - One commit, "Edit opening". Never refused: the geometry does not change.
  - The placing card does not get it, because `glazing` is not part of `OpeningSpec` and `presetOf` is untouched.
  - Copy, paste, duplicate and repeat carry the field. The brush does not (it carries glass only).

Tests:
- `glassFixed` table: absent/none → false; absent/blocks → true; `sliding` + blocks → false; `fixed` + none → true; a door with `fixed` → false.
- Walk: blocks glass at sill 0 stops the walker; `glassWall` (pattern none) passes; `fixed` stops; `sliding` + blocks passes.
- The v21 house's 6 m blocks wall now stops the walker (an intended behaviour change, noted in OBSTACLES). That house is still enterable through its door.
- The card shows the buttons only for low glass, and a click is one undo step.

### Gap 3: room at the foot and the top, a warning (stair-rules piece)

- V10. Two zones, in the stair's local frame (going-aware, after V20):
  - Foot zone: across the first flight's width, `STAIR_END_CLEAR` deep, out from the first step's front edge (against `first.along`).
  - Top zone: across the last flight's width, the same depth, out from its head edge, where head = `last.at + last.along * (last.risers - 1) * going`.
  - Both zones are shrunk by `TOUCH_SLACK` at each side, so a wall the stair runs along does not count.
  - Spiral: the foot zone lies against the first tread's leading radial edge, from the post to the outer radius, on the side the climb comes from. The top zone lies outward from the chord of the arrival edges, chord wide.
- V11. `STAIR_END_CLEAR = 0.6` (the house test's figure; see decision D1).
- V12. Which floor each zone is on:
  - Foot zone: the stair's own level, at its bottom (`base`).
  - Top zone: the surface it reaches. With `reachesAbove`, that is the level above. Otherwise it is the stair's own level at bottom + climb, for example a platform.
- V13. What blocks a zone:
  - (a) Wall bodies of `wallsOnLevel(zone level)`. Tall walls rising into the level count. Hidden walls count. Walls that `hangsOver` that level do not, and nor do low walls whose top is at most `STEP_UP` over the zone's floor.
  - Walls are **parted at doorways the walker could pass**, the walk's `doorwayOf` test measured from the zone's floor: an opening that is not round, not fixed glass, in a wall that does not `hangsOver` its own level, whose sill (level base + `bottomOf(wall)` + `sill`) is at most `STEP_UP` over the zone's floor and whose top (sill + `springing`) is at least `WALKER_HEIGHT` over it leaves its width clear. A door only parts the wall on the wall's own level: in a level a tall wall rises into, it is solid. This lets split-house's top through its opening.
  - (b) Columns.
  - (c) Other stairs' footprints on that level.
  - (d) Placed railings (`railingWalls`).
  - (e) A drop: on an upper level, a point covered by neither `slabTest` nor a drawn floor or platform of that level. On the ground, a point off the lot.
  - Furniture does not count, because it moves.
- V14. The clear depth is the largest d, in 0.01 m steps rounded down, for which the zone d deep is clear. The warnings are, foot first:
  - `"Tight at the foot: 0.42 m clear (0.6 m is comfortable)"`, and the same with "top";
  - `"No floor to step onto at the top"` (or "foot") when d = 0 because of (e).
- V15. Warning only. `stairProblem` is unchanged by V10-V14, and nothing is refused, so old houses still load and place as before.
  - `stairEndWarnings(doc, stair): string[]` lives in a new file, `src/features/stairs/stairClearance.ts`.
  - The selected stair's card lists the warnings under the width warning, using the same `<p className="stair-warning" role="alert">`.
  - The tool card and the ghost show nothing, so Classic pixels stay the same.
- Expected with V13 doorways (needs rechecking, since the probe counted walls whole):
  - cottage foot 0.42 and v15 foot 0.32 would warn;
  - OGH 0.63/0.63 would not;
  - split-house: its top gap of about 0.28 m before the wall has no floor (the block level has no rooms), so it would still read "No floor" unless the threshold step counts as floor. See D2.

Tests (`stairClearance.test.ts`):
- a wall 0.09 m from the foot gives 0.09; a door in that wall gives clear; fixed glass gives 0.09;
- a tall wall from below counts, and a hanging wall does not;
- a top zone over a void gives "No floor"; a stair climbing to a platform measures on the platform;
- spiral foot and top;
- the expected warnings on the reference houses are pinned in a table;
- the card renders the warning.

### Gap 4: walls under a flight where there is headroom (stair-rules piece)

Decision: **a wall may stand under a straight, L or U stair when its top is at or below the stair's underside everywhere its body is under the stair.** Rising tops that follow the flight are deferred (D4).

- V16. The underside of each stair part, from the stair's bottom (level floor + `bottomOf(stair)`), as drawn. The constants are moved once into `stairGeometry.ts` as `stairUndersides(plan)`, which returns local rings with a linear height function, and StairMeshes and `meets.ts` import them from there:
  - a flight: `flight.bottom + max(0, along*slope + rise - drop)`, where slope = rise / going and drop = `STRINGER_DEPTH * hypot(1, slope)` (the `flightProfile` bottom line, taken across the full width);
  - a landing: `landing.top - TREAD_THICKNESS - LANDING_DEPTH` (0.24 below its top).
- V17. In `stairProblem`, an own-level wall that today "crosses" the outline is allowed when its body overlaps at least one part and, for every part whose full box (no slack taken off) it overlaps by more than 1e-6 m²:
  - `wallTop(doc, wall)` (low walls: `low`) is at most `bottomOf(stair) + underside` at every vertex of the overlap. The overlap is the wall's body quads per polyline segment, turned into the stair frame and clipped with `clipToRect` (`clashes.ts:82`). Because the underside is linear per part, the vertices are enough.
  - The wall is still refused when it rises to the roof (`toRoof`), when the stair is a spiral, or when any overlap fails.
  - The message stays `'crosses a wall'` / `STAIR_REFUSED`.
- V18. Nothing else changes:
  - The stair's hole, its railing and `STAIR_UPSTAIRS_WALL` stay as they are.
  - Low walls already split rooms and join to taller walls (v17 rules 9-10), so a store under the stair is a room.
  - The walker meets the walls as drawn.
  - Furniture under a flight still reddens (stair footprint = solid, `clashes.ts:189`); noted.
  - The wall tool still does not check stairs (one-sided, as today); see D5.
  - Tall walls rising from below are still not checked against a stair (`wall.levelId === stair.levelId`, line 67); noted.
- V19. The rule only allows more. No reference stair has a wall under it, so every reference house builds unchanged.

Tests:
- 3 m straight stair: a 1.0 m low wall under the high end is allowed; 2.6 m under the same place is refused; any wall within the first 0.19 m is refused.
- OGH U: 1.50 m under the landing is allowed, 1.55 m refused; about 1.9 m under the second flight at along 0.46 is allowed.
- A spiral with any wall is refused; a wall that only touches the outline is allowed; a curved low wall under the high part is allowed.
- With going 0.23 (V20) the slopes follow.

### Gap 5: a compact stair by its going (stair-geometry piece)

Decision: **a per-stair going (tread depth) with the riser height tied to it by a step rule.** It needs no new kind and no new geometry, and the save gains one optional number.
- Winders were rejected: they need new treads, walker surfaces, handrails, hole outlines and meshes, and SPEC v12 rule 13 excludes them.
- The limits sit inside the UK private-stair limits: rise at most 0.22 m, going 0.22-0.30 m, pitch at most 42°, and 2R+G between 0.55 and 0.70 ([Designing Buildings: stair design](https://designingbuildings.co.uk/wiki/Stairway), [TRADA: Staircases step-by-step](https://issuu.com/trada/docs/21_-_staircases_step-by-step_a_geometry_lesson); searched, not read in full).

Rules:
- V20. `Stair.going?: number`, from `STAIR_GOING_MIN` 0.23 to `STAIR_GOING_MAX` 0.30, in 0.01 steps. Absent means `STAIR_TREAD` 0.28, and 0.28 is never stored.
  - Absent: risers come exactly from today's code (`STAIR_MAX_RISE` 0.18).
  - With going g: max rise = round4((`STAIR_STEP_RULE` 0.64 - g) / 2), so 0.205 at 0.23, 0.18 at 0.28 and 0.17 at 0.30. Risers = ceil(h / maxRise - 1e-9).
  - Pitch at most atan(0.205/0.23) = 41.7°; 2R+G at most 0.64.
- V21. Every length that reads `STAIR_TREAD` reads the stair's going instead. `StairPlan` and `StairFlight` gain `going`, and consumers stop importing the constant. The call sites:
  - `core/stairs.ts` (`stairRisers`/`stairLength`/a/b, with going passed in);
  - `stairGeometry.ts` (`flightTreads`, `flightProfile`, `treadSpans`);
  - `StairMeshes.tsx:134`, `StairArrows.tsx:30`, `stairRules.ts:93-99` (`fitAt` gains `going` in its shape Pick);
  - `handrails.ts` (through the plan);
  - `meets.ts` `stairParts` (through `flightTreads(flight)`, no edit needed);
  - every `Pick<Stair,…'split'>` that builds a stair for a plan (`landing.ts:21,33,59`, `StairMeshes.tsx:75`) gains `'going'`.
- V22. A spiral ignores going (30° wedges, risers as today). Its card hides the field, and a stored value stays.
- V23. Cards: the tool card and the selected card get "Going" (23-30 cm, 1 cm steps) with a readout "18 steps of 19.4 cm".
  - Under 0.25 m, the warning `"Steep: fine for a loft, tight for a home"`, the same style as STAIR_NARROW.
  - A selected-card change is one commit, "Edit stair", refused with `STAIR_REFUSED` when `stairProblem`.
  - `stairSettings.going?`; `newStairShape` stores it only for a non-spiral stair whose going is not 0.28.
  - `split` is clamped by `stairSplit` as today.
- V24. Result at 3.5 m rise, width 0.9, going 0.23:
  - 18 risers of 0.194 m (40.2°), split 9, **U 2.74 x 1.80 m** (today 3.42 x 1.80); 2.44 m at width 0.6;
  - straight: 3.91 m (today 5.32 m);
  - at going 0.24: 2.82 m; at 0.25: 2.90 m;
  - at going 0.26, 19 risers (an odd count) give 3.24 m.
  These are arithmetic from the code; **unverified** until built.

Tests:
- absent going gives the same plan, byte for byte (deep-equal), as today for every kind at 2.6/3.0/3.2/3.5 m;
- risers per going table;
- U box 2.74 at 0.23/0.9 m;
- treads, stringer profile, handrails and walker treads at going 0.23;
- `fitAt` with going;
- the card commit and refusal;
- spiral unchanged with going set.

### Save v20 (foundation piece)

- `HouseDoc.version: 20`; `doc.ts` writes 20; `readDoc` accepts 1-20.
- `Opening.glazing` is read from v20 only: `'fixed'` or `'sliding'`, anything else refused. Below v20 it is not read.
- `Stair.going` is read from v20 only: it must be a number, is pulled into 0.23-0.30 and rounded to 0.01, and a result of 0.28 is dropped. A non-number is refused.
- Every older save loads with neither field, so a doc that uses none saves to the same text apart from the version.
- Also in this piece:
  - update the 12 files that pin 19, including `reference/optical-glass.json` (the version only), `save.test.ts` and `saveV15-18.test.ts`;
  - add `save.v20.test.ts`;
  - add the constants (`STAIR_GOING_MIN/MAX/STEP`, `STAIR_STEP_RULE`, `STAIR_END_CLEAR`);
  - add `glassFixed` (V5) with its test.

### Stacked stairs (stair-rules piece, advisor)

- V25. `stairRuns(doc, stair)` leaves out only the stretch of the hole's edge that lies along the foot edge of a stored, not hidden stair standing on the level above: the first step's front edge, across the first flight's width (a spiral has none), within 0.01 m of that edge's line and along its length. Everything else of the hole's edge keeps its runs, even where it lies on that stair's outline, so a lower stair's railing never crosses the foot of the stair above it and still guards the rest of the hole. Stretches shorter than a post are dropped, as elsewhere. In the Optical Glass House the ground stair has its railing again and loses only x 11.15, z 0.15 … 1.05, the upper stair's foot (advisor, for the user: narrowed from "inside the upper stair's footprint", which took the whole railing there).
- V13 readings (advisor, for the user, accepting the v25d builder's): stepping off a raised floor (a platform) counts as a drop, so a stair onto a platform can be tight at its edge; the stair's own footprint counts as floor (a spiral's top zone lies over its own hole); hidden columns and other stairs block a zone, as hidden walls do. Platforms themselves are not blockers (end list).

### Must not change

- Classic-look Orbit and Plan pixels, and New-look Orbit pixels. Only HUD cards change.
- The geometry fingerprints of all 14 reference houses and the user's house (67890ad/257), except optical-glass if D3 is taken.
- Old saves load to the same text apart from the version.
- `stairProblem` gives the same answer for every existing stair; it only becomes more permissive (V17).
- The v14 stair walk, all walk tests, and the whole suite stay green.
- Intended behaviour changes, to be noted in OBSTACLES: block-glass doorways close (v21 house, OGH inner glass wall), and hole railings stop the walker.

## R2: pitched roofs take the wall that holds each edge (advisor, for the user, 2026-12-13)

Design note: scratchpad `design-r2.md` (senior, on 8b660f7). Rules:
- P1. A pitched roof (gable, shed, butterfly, hip, mansard, cone) is built as today on its face outline: the drawn outline with each edge's line moved out by `outer - 0.075`, corners where neighbouring moved lines cross. When every move is under 1e-9 the face outline is `roof.nodes` itself (the same array), so every output stays byte-identical.
- P2. `pitchedEdgeFaces(doc, roof)` gives each drawn edge `{ outer, inner }`: an edge under a wall of the level above keeps {0.075, 0.075} (checked first); else an edge held by walls (roof1's `holding` test) takes the wall with the largest outward face, `outer` = that face, `inner` = its other face; every other edge keeps {0.075, 0.075}. The flat-roof `edgeSupports` never reaches a pitched builder.
- P3. One pitch per slope: each slope's underside passes through the outer top corner of its own wall, so the plane lifts by (outer - 0.075) * tan(pitch) at a held eave, and the ridge (or butterfly valley) moves to where the planes meet.
- P4. Where neighbouring edge normals turn by less than 45 degrees (strictly, by more than 1e-9: a 45 degree corner is not shallow), both edges take the larger move. Decided per edge, so on a many-sided roof a thick wall's move can spread round the ring (end list). Every consumer measures an eave from the edge's effective face, `0.075 + move`.
- P5. Gable, shed and butterfly end pieces take the holding wall's inner face too: as thick as the wall below, flush both sides.
- P6. A cone takes the largest `outer` of its arcs (one circle).
- P7. Curved edges of a hip or mansard keep 0.075 (end list) unless the code already handles them through `onArc`.
- P8. A face outline whose skeleton fails (or that folds over itself or turns inside out) falls back to today's roof (warnOnce); every consumer reads that same decision. Dormers are never deleted by a wall edit; a dormer that no longer fits behaves as an unfit dormer does today.
- Must not change: with every edge's faces at {0.075, 0.075} the output is byte-identical (gableGolden, dormer snapshot, the T0 baseline); no reference house changes (all 8 pitched roofs resolve to 0.075).

## R3 corners: a flat roof's sharp corner covers its walls (2026-12-13)

- Where both edges at a convex flat-roof corner sharper than 90 degrees stand on walls, every point of the walls' joined corner (walls mitre out to 2 x thickness) lies at least the smaller of the two overhangs (plus the hung roof's proud) inside the roof. If the plain bevel already does that, the corner is as before; otherwise it is cut square to the bisector at the furthest wall point + that clearance (or at the pushed edges' crossing, if nearer).
- Only the walls holding the two edges at that node count. At a three-way junction a third wall's end may stand past the roof.
- The parapet edge takes the slab's decision: cut where the slab is cut, moved in by its inset, never off the slab.
- Floors, pitched roofs and every other corner are unchanged. Old saves load as they are; a roof with such a corner grows there, and its parapet moves with it.

## v26: end-list fixes (2026-12-13)

- Stairs: on an L or U stair the handrail on the outside of the turn runs round the landing's far corners (HANDRAIL_INSET in, at the landing's top + HANDRAIL_HEIGHT); the inner rail is unchanged. The walker reads a handrail at its drawn section, 0.04 m.
- V16 holds: the walker imports TREAD_THICKNESS and LANDING_DEPTH from the stair geometry.
- V25 for spirals: a spiral standing on the level above takes out the stretch of the lower stair's hole railing that lies under its first tread.
- V13 amended: a platform (a floor) on the zone's level whose top is more than a step above the zone's floor is a blocker in the 0.6 m foot and top check; a step-high one, or the one the zone stands on, stays floor.
- Framing builds each roof as drawn (supports, faces, corner covers): the cottage's and the Optical Glass House's frames move by up to 0.075 m.
- North wraps into [0, 360) (typed, stepped and read); latitude still clamps.
- Names (rooms, projects) clip by whole characters (graphemes).
- A pendant is drawn no longer than its level's height less 0.3 m (never under 0.1); the stored height is unchanged.
- A ceiling fixture in a repeat moves to another level only when a copy's step lands exactly on that level's floor; it then hangs from that level's ceiling.
- `load` ignores a value with no levels (parseDoc never yields one).

## v27: the WebGPU port (2026-12-14)

The port finishes the WebGPU trial (B4) behind `?renderer=webgpu`; WebGL stays the default and draws exactly as before.

- Tool lines: every site draws through `src/scene/lines/Line.tsx`: drei's `Line` in WebGL (same props, nothing else), and in WebGPU three's `Line2` with `Line2NodeMaterial`, in its own lazily loaded chunk. Pixel widths, dashes, opacity, depth test and draw order carry over.
- Colour order as WebGL's postprocessing: tone mapping (NEUTRAL) leaves linear colour; the outlines are screen-blended in linear; the grain is postprocessing's Noise with the SOFT_LIGHT blend at 0.4, reproduced line for line (`src/scene/grainGPU.ts`); sRGB is encoded once at the end. three's film node is not used.
- The node sky keeps its clouds still (`cloudSpeed` 0), as WebGL's Sky does (its `time` uniform is never moved), in the background and in the environment light.
- GPU meter: three r187's timestamp read is the last frame's GPU time, reported as it is.
- Not the default renderer in v27; v28 makes it the default (the user's call, 2026-12-14).

## v28: WebGPU is the default renderer (the user's call, 2026-12-14)

- Before the app's modules load, main.tsx settles the renderer: WebGPU when `navigator.gpu.requestAdapter({ featureLevel: 'compatibility' })` gives an adapter within 4 s; WebGL when there is no `navigator.gpu`, no adapter, an error, a timeout, or `?renderer=webgl` (which skips the probe). `?renderer=webgpu` no longer means anything.
- If WebGPU's `init()` fails, or three quietly falls back to its own WebGL 2 backend (`backend.isWebGLBackend`), the page reloads with `renderer=webgl` (other parameters kept): WebGL visitors always get the proven WebGL path.
- On WebGPU the tool-line chunk loads with the app and is drawn directly once loaded, so a page's first tool line shows as fast as on WebGL.
- While WebGPU compiles the first scene (`compileAsync` after two frames, at most 30 s), the toast area shows "Preparing the 3D view…".
- The WebGL path draws exactly as before when chosen.

## v29: bounced light (DDGI on WebGPU)

Decision and reasons: DECISIONS "v29 decision". Measurements that set the targets: OBSTACLES "v29 probe-grid spike".

1. WebGPU only. On WebGL, and with the switch off, the scene draws exactly as v28 (same grab grids, no GI chunk fetched).
2. Probes: a world-aligned grid over the house plus a 1 m margin, half a metre apart (2026-12-15, the user's choice; was about 1 m), capped at 16,384 (was 4,096; spacing grows in 1.25 steps to stay under). Past the grid's sides and top the probes' light fades into the open sky's light over half a spacing (2026-12-15, the lit-square fix). Each probe keeps an octahedral irradiance map (8x8) and a distance / distance-squared map (16x16), updated every frame with hysteresis (DDGI, Majercik et al. 2019).
3. Rays: traced in WebGPU compute over three-mesh-bvh's `BVHComputeData` (three-mesh-bvh pinned to exactly 0.10.1). A ray that misses sees the sky.
4. What the rays see: every visible opaque mesh that casts or takes a shadow (floors and ceilings that cast none still stop light and colour the bounce), the site ground included. Not glass, not overlays, ghosts, tool lines, labels or the sky mesh. View states already unmount or shorten parts (Plan and roof-off unmount roofs, cutaway shortens walls, upper levels unmount), so the set follows them; the BVH is rebuilt whenever that set or any of its geometry changes.
5. Shading a hit: the hit material's base colour (linear) times (sun, through a shadow ray, plus the previous probes' irradiance for further bounces), plus LightPool's 8 point lamps at night, each with three's distance falloff and one shadow ray. A lamp switched on or off, moved or edited opens a 1.6 s quick window round it; a pool light the view moved to another fixture (walking past more than 8 fixtures) is a slow 1x step.
6. Applying it: an environment node (`DDGIEnvironmentNode`, on node-material subclasses registered for `MeshStandardMaterial` and `MeshPhysicalMaterial`, chosen per material by a `ddgiProbes` mark in the cache key) samples the eight surrounding probes with DDGI's visibility (Chebyshev) and back-face weights and replaces `iblIrradiance`; reflections are scaled by the probes' luminance against the open sky's. Two textures for the whole house. Three's original classes are restored when no system is on.
7. While it is on: the hemisphere light is off; rays that miss see the environment map at full strength, following `environmentRotation`. At night the sky is black, so a room with no lamp lit is near black (end list).
8. Targets (as measured, f864ea1): on the v21 box with the environment at 0, inside within about 10 above the baked reference 103 (104.8); a sealed room at most 2 (0.8 / 1.0); outdoors within 10% of Off (within 3.7%); tint at least 9 (9.3); with the setting Off, grab grids equal to main within main's own grain. Edits refresh in about 1 s: closing a room's openings reaches within 1 of final (5-frame mean) at 1.01-1.05 s and opening at 0.6-1.25 s at a real ~22 FPS (the 1 s line is missed by up to about 50 ms; end list). Sun changes and the end of a time-of-day drag within 3 s. Idle noise and time-of-day drag shimmer (frame-to-frame sd of the 32x32 view) at most Off + 0.1 on the same run. Frame gaps under 50 ms on the 40-room house for edits, drags, Off and On within the 60 s keep; a fresh On is 44-50 ms (cluster-tree build, end list); a Plan round trip no worse than v28's. GPU queue time within one frame at the display's rate.
9. The switch: a "Bounced light" Off / On row in the Sun popover, shown only on WebGPU. Stored per browser under `house-builder:bounce` (never in the house file), default Off; `?ddgi=1` / `?ddgi=0` decide one page load and are never stored. The DDGI code is its own chunk, fetched only when the setting is On, the renderer WebGPU and the look New (drawn, so not Plan or Elevation). A system is kept 60 s after Plan, Elevation or Classic so the way back does not rebuild.

## v31: photo textures (Poly Haven, New look, opt-in) (advisor, for the user, 2026-12-14)

1. **Setting.** "Photo textures", a row in the same popover as "Bounced light", New look only, both renderers. Per browser under `house-builder:photo`, never in the house file, default Off. `?photo=1` / `?photo=0` override that load only.
2. **Kinds, first wave.** wall brick (`red_brick_03`, 1.0 m tile), floor oak (`wood_floor`, 1.7 m), roof shingle (`grey_roof_tiles_02`, 1.5 m), tile sizes from Poly Haven's `/info` dimensions. Stairs in oak reuse the oak maps only if they already share oak's drawn pattern. Every other kind stays drawn; a further kind needs its own side-by-side, looked at, before it joins.
3. **Maps.** 1k JPG only: a diffuse made neutral (linear, divided per channel by its mean, then by a headroom H so 8 bits hold it) and Poly Haven's `nor_gl` re-centred so its mean normal is +Z (the brick and shingle maps lean 5° and 9°), at normalScale 1. Shipped once in `public/textures/photo/v1/`, with the manifest (ids, CC0, dimensions, H) and the normalise script committed beside them.
4. **Colour.** Material colour = finish colour (linear) × H × the drawn pattern's effective mean for that kind, so a house looks as bright with photo On as Off and bounced light's albedo hardly moves. The user's colours and NATURAL still tint.
5. **Loading.** Lazy, per kind, on the first New-look material of that kind while the setting is On: fetch, `createImageBitmap` flipped, one texture per kind, clones per unit sharing it. Swapped into the existing `map` / `normalMap` slots in place, no shader rebuild. Off, Classic, or a failed fetch keep or restore the drawn finish; a failure is not retried in that page and never throws.
6. **Lines.** Classic draws exactly as main. New with the setting Off fetches no texture bytes and differs from v30 only by its filtered drawn normal maps (DECISIONS "v31 photo textures", fix 3): grab grids inside reload noise, joint contrast on a grazing wall about 1.5% lower. On WebGPU, zero pipeline errors and no undrawn photo surface over 40 cached loads, 10 Bounced light switches and 10 Photo switches; photo On builds no render pipelines beyond Off; Classic fetches none even with the setting On. No frame over 50 ms when maps arrive, with Bounced light On still engaged. Tint with the red wall itself in photo brick within 0.4 of the same wall in drawn brick; photo albedo within 2% of drawn. The 40-room house's orbit shimmer with photo at most drawn + 0.1. Thumbnails and finish cards stay drawn.

## v34: glass thickness (the user's answers, 2026-12-14)

1. **Which glass.** Window and glazed-door panes only: every opening part with material `glass` in `openingModel.ts` (rectangles, arched and round outlines, corner windows). Railing glass (1.2 cm), facade glass screens and the glass sweep of an opening on a bent wall keep their own thickness.
2. **The field.** `Opening.unit?: GlassUnit`, where `GlassUnit = { kind: 'thin' | 'single' | 'laminated' | 'double' | 'triple' | 'block' } | { kind: 'custom'; mm: number }`. Absent means Thin. Save version 21: the field is read only from version 21 on; an unknown kind or a non-object is refused like an unknown glazing; `mm` is rounded to whole millimetres and pulled into 4-100. Absent is not written.
3. **Layers, glass + air, millimetres.** Thin 10 (one slab, exactly today), Single 6, Laminated 10 (one slab), Double 4 + 16 + 4 = 24, Triple 4 + 16 + 4 + 16 + 4 = 44, Block 80 (one slab), Custom `mm` (one slab). The unit is centred on the frame's centre (`frameZ`), as today's pane.
4. **Fit.** The drawn unit is at most `frameDepth - 10 mm` deep. When it must shrink, panes keep their thickness and the air gaps shrink equally; a one-slab unit shrinks itself. The card says so in one line ("Drawn 70 mm to fit the frame"). Both halves of a corner window fit to the shallower of their two frames.
5. **Spacer.** Double and triple draw a dark spacer bar in each air gap, 10 mm wide in the pane's plane, running round the inside of the frame on rectangles and corner windows. Arched and round outlines draw the panes without a spacer (known miss). The spacer is a new part material `spacer`: dark grey, slightly metallic in New, a flat dark grey in Classic; casts no shadow, like the glass.
6. **Glazing bars.** Any bar or mullion that crosses the glass is at least the drawn unit's depth + 10 mm deep, so it shows on both faces; otherwise bars are as today.
7. **Glass material.** Thin keeps today's material exactly. Other units: the New glass material's transmission `thickness` is the larger of the pattern's thickness and the thickest single layer (Single 6, Laminated 10, Double/Triple 4, Block 80, Custom `mm`). Thickness is a uniform, not a shader key: no new render pipelines for glass; the material cache key includes it. **A stacked unit is as clear and as tinted as one pane**, in both looks: New's glass is opaque-drawn transmission, so the near pane hides the far ones; Classic's glass is alpha-blended (`GLASS_OPACITY`, no depth write), so each of n panes draws at opacity `1 - (1 - GLASS_OPACITY)^(1/n)`; New's clear (non-transmission) glass does the same. Clear glass keys its material by pane count only.
8. **Card.** In the selected opening's Glass card (fill glass only), a "Thickness" option group: Thin, Single, Laminated, Double, Triple, Block, Custom; under it one line giving the layers ("24 mm: 4 glass, 16 air, 4 glass"); Custom shows a millimetre number field 4-100. One pick is one commit, "Glass thickness". The railing card has no thickness group, nor does an opening on a curved wall. The app selects one opening at a time, so the card edits that one; on a corner window the edit sets both halves.
9. **New openings.** Every opening the tool makes, whatever its fill, takes the last thickness picked in the card in this page; the first in a page is Double. A pasted lone opening holds its own unit for its own fill, with the same lifetime as held glass and glazing: a pasted window's unit goes only to the tool's next glass fill, a pasted door's to the next door of that fill. Copies, repeats and pasted openings keep their own unit. The placement ghost shows the unit it will place.
10. **Corners and other glass.** A corner window cuts each layer (pane and spacer) at the mitre plane at its own depth, so the twin's layers meet and never cross. Any other glass part an opening draws (a glazed door's leaf, if it has one) follows the unit the same way; the glazing flag (fixed or sliding) changes nothing drawn.
11. **Lines.** A save without `unit` (every old save) draws exactly as main: grab grids inside reload noise and equal render pipeline counts, Classic and New, WebGPU and WebGL. Double, Triple and Block read at the frame edge and seen from a corner. Custom with a missing or non-number `mm` is refused. A unit held for the fill wins over the last-used unit while it is held. A house whose windows are all Double: at most +1 ms GPU against Thin at a standing pose and close to a big window, nothing over 50 ms at load or at a Bounced light switch, zero pipeline errors over 10 cached loads and 5 Bounced light switches on WebGPU. Bounced light and the walker treat the panes as today's pane.

## v35: traced glass (the user's answers, 2026-12-15)

Why: DECISIONS "v35 traced glass". Design (files, data layouts, shader outline): `design.md` in the orchestrator's scratchpad (`scratchpad\v35\design.md`); where it and this section differ, this section wins.

1. **Setting.** "Traced glass", Off / On, in a row right under Bounced light, stored per browser (`house-builder:tracedglass`, `?rtglass=1` / `?rtglass=0` for one load), default Off. It acts only when Bounced light is On, the look is New and the renderer is WebGPU. While Bounced light is Off the row is greyed ("Needs Bounced light") and the stored choice is kept: Bounced light On again brings Traced glass back as stored. Classic and WebGL show no row change and load nothing of it.
2. **Which glass.** A pane is traced when its glass is clear (`isClearGlass`: pattern none, roughness at most 0.3), it carries unit data, it is flat (not on a curved wall) and its unit is not Block. Every other glass (ribs, blocks, hammered, frosted, the Block unit, glass on curved walls) draws exactly as today, and a traced ray crossing it passes straight through with its tint. Spacers are in no ray.
3. **What a traced pane shows.** Per pixel, at full resolution: a reflection and the view through it, both traced against the house. A hit that is in the frame and seen from the camera through nothing but glass takes the screen's own colour; any other hit is shaded with its own textures (colour and normal maps, photo maps included), lit by the sun through a shadow ray, the lamps, the probes' light (with the v29 edge fade) and the environment's reflection. No hit is drawn as a flat colour (the count of flat records is 0 on every house we ship). Rays that miss see the sky as today's glass does.
4. **Units.** A Double or Triple draws its traced colour on the camera-side outer pane only; its other panes draw nothing while Traced glass is on. The view through it is shifted by the unit's total glass and air, as one closed-form step; a ray never meets its own unit's other panes. Railing, void and dormer glass is traced as a one-pane unit of its drawn thickness.
5. **One BVH.** The rays use Bounced light's BVH; Traced glass adds the panes to it as one extra object that the probes' rays never see. The probes' light is the same with Traced glass On or Off (grab grids within reload noise), and a change to glass only never resets the probes.
6. **Switches.** Switching Traced glass, or Bounced light with Traced glass stored On, never makes a frame over 100 ms and compiles nothing in a frame (shaders compiled ahead, as Bounced light does). 10 undelayed cached loads with both On: 0 pipeline errors, every surface drawn. An edit elsewhere in the house never makes glass fall back to today's look for a moment (panes are known by their unit, not by mesh identity).
7. **Off is today.** With Traced glass Off (or not acting), the app draws as main: grab grids within reload noise, equal render pipeline and program counts, nothing extra built or allocated. With Bounced light alone On, the same against main with Bounced light On.
8. **Speed.** With both On, frame p95 at most 50 ms (20 FPS) on a quiet GPU at: the Optical Glass House street and court poses, the 40-room house standing and orbit, and the glass box (6 x 3 m clear Double windows) from inside and through both windows. Measured on the v32 spike with the half-metre grid: OGH street 40/45 ms, glass box 11-17 ms. If a pose fails after the cheap knobs (design E), half resolution (design F) is built as a follow-up round.
9. **Save.** No change; old saves load and draw as before.
10. **Not in v35:** tracing patterned or frosted glass (needs half resolution with temporal smoothing), curved-wall glass, water, ghosts and overlays in the rays, WebGL and Classic.

## v36: parametric facades (the user's answers, 2026-12-15)

Why: DECISIONS "v36 custom facade" (rounds 1–3), RESEARCH-FACADE.md. The prototype (local branch `v36-proto`, `?proto=facade`) is a reference for feel only; where it differs, this section wins.

Words: a **pattern** is a facade layer made of a **cell** (a box w × h × d holding **parts**) repeated over a face by a **layout**, with **rules** that change each copy by its position. A **driver** gives each copy a number 0..1; a rule maps it through an **ease** to a property between `min` and `max`. A **preset** is a named starting pattern (or one of the four old kinds).

### Data (phase A)

1. **Kinds.** `FacadeKind` gains `'pattern'`. The four old kinds keep their fields, code and look exactly (curved walls and "Over openings" included); in the card they are listed as presets. Only `'pattern'` uses the new fields.
2. **Types** (`src/core/types.ts`; lengths in metres, angles in degrees):
   - `Facade` gains `pattern?: FacadePattern` (present exactly when kind is `'pattern'`).
   - `FacadePattern { cell: FacadeCell; fit: 'fixed' | 'stretch' | 'count'; countX: number; countY: number; jointX: number; jointY: number; rowOffset: number; colOffset: number; offsetX: number; offsetY: number; atOpenings: 'skip' | 'cut'; band?: { x0: number; x1: number; y0: number; y1: number }; rules: FacadeRule[]; preset?: string }`. `rowOffset`/`colOffset` are fractions 0..1 of a pitch (row j shifts sideways by `j·rowOffset` pitches mod 1; column i shifts up by `i·colOffset` pitches mod 1). `band` is a rectangle on the face measured from the face's start (the wall's start node) and its bottom; absent = the whole face.
   - `FacadeCell { w: number; h: number; d: number; parts: CellPart[] }`, at most `CELL_PARTS_MAX = 24` parts.
   - `CellPart { kind: 'box' | 'wedge' | 'cylinder' | 'prism' | 'panel' | 'mesh'; x; y; z; sx; sy; sz; pitch; yaw; roll; material: FacadeMaterial; outline?: Vec2[] /* prism only, ≥3 points */; holes?: { shape: 'round' | 'square'; pitch: number; open: number /* 0..0.8 */ } /* panel only: a perforated sheet */ }`. `(x, y, z)` is the part's centre from the cell's centre on the face, z out of the face. `mesh` is a sheet with a woven look (alpha texture), `open` fixed at 0.5.
   - `FacadeMaterial { kind: 'brick' | 'terracotta' | 'corten' | 'aluminium' | 'timber' | 'grc' | 'concrete' | 'painted' | 'glass'; color: string }`.
   - `FacadeRule { property: 'push' | 'turn' | 'tilt' | 'size' | 'omit' | 'shade' | 'open'; driver: FacadeDriver; min: number; max: number; ease: 'linear' | 'in' | 'out' | 'inOut' | 'step' }`. `push` metres out of the face; `turn` about the cell's vertical axis, `tilt` about its horizontal axis along the face; `size` a scale factor; `omit` drops the copy where the eased value ≥ 0.5 (min/max unused); `shade` darkens (−) or lightens (+) the colour by a fraction; `open` sets a panel's hole open ratio. Rules apply in order; two rules on one property add (omit: either drops).
   - `FacadeDriver` = `{ kind: 'constant'; value }` | `{ kind: 'wave'; direction; length; phase }` | `{ kind: 'point'; x; y; radius }` | `{ kind: 'curve'; points: Vec2[]; radius }` (≥2 points, a polyline on the face) | `{ kind: 'noise'; scale; seed }` | `{ kind: 'height' }` (0 at the bottom of the face or band, 1 at its top) | `{ kind: 'openings'; radius }` (1 at an opening's clear rectangle, 0 at `radius` and beyond) | `{ kind: 'image'; data: string; width: number; height: number }` (greyscale bytes, base64, at most 64 × 64; white = 1; stretched over the face or band).
3. **Limits** (`src/core/constants.ts`, `FACADE_PATTERN`): cell w and h 0.02..3, d 0.005..1; part sizes 0.005..3; joints 0..0.5; counts 1..400; offsets −10..10; rule push −1..1, turn/tilt −90..90, size 0.1..3, shade −1..1, open 0..0.8; wave length 0.1..100; radius 0.05..100; noise scale 0.05..100; seed integer. `FACADE.gap.max` becomes 1 (default stays 0.05; presets set 0.3 for screens and slats). Copies per face or screen: at most `PATTERN_COPIES_MAX = 20000`; beyond, the layout stops adding copies and the card says so.
4. **Save v22.** Versions 1–21 load unchanged. A `pattern` facade is read only from v22; its numbers are pulled into their limits; a bad part kind, material kind, rule property, ease or driver kind drops that part or rule (not the layer); a part outside the cell is kept (parts may stick out of the cell); `image` data that does not decode to `width·height` bytes (at most 64 × 64) drops the rule; a cell with no parts keeps the layer (it draws nothing). A v22 save round-trips every field. Railing `kind: 'screen'` (rule 14) is read only from v22.
5. **Travels with its wall** as `facade` does today (copy, split, heal, mirror, turn, clipboard, repeat, saved parts, hide, lock, bulldoze): a split wall's two halves each keep the whole pattern, measured from their own start (the band and the drivers' positions are cut and shifted so the part on each half stays where it was; a band or curve falling wholly on the other half is dropped on that half); a reversed or mirrored wall swaps sides as today and keeps the pattern's numbers (its drawing may flip: a known limit).
6. **Pure engine** (`src/features/facade/pattern/`, no React, no three): `placeCopies(pattern, face: { length; height; openings: Rect[] }) → Copy[]` (`Copy { x; y; push; turn; tilt; scale; shade; open; scaleX; scaleY; clipped: boolean }`), the drivers, the eases and the rules. Laid out as the prototype's `placeCells` with: column offset, joints per axis, the band, `PATTERN_COPIES_MAX`, `omit`, and `clipped` set for a copy that crosses the face's (or band's) edge or, with "cut", an opening's clear rectangle (`FACADE_CLEAR`). With "skip" a copy whose box (after its own scale, before turn) meets a clear rectangle is dropped. Fixed size trims the copy at the face's ends (Q25). Deterministic: the same pattern and face give the same copies (noise is a seeded value noise, no `Math.random`).

### Drawing (track B)

7. **Instanced.** One instanced mesh per (wall side or screen, part, material); per-instance matrix and colour (shade). A copy with `clipped` is drawn as its own cut geometry: the part's solid intersected with the face (or band) rectangle minus the clear rectangles, extruded through the depth, computed with manifold, capped solid (Q26), cached by (part, copy transform); at most 2 000 clipped copies per face, beyond that they are dropped (the card says so). Panels draw holes as an alpha-tested texture made from `holes` and the `open` rule; mesh as an alpha texture. Glass parts use today's New glass material (not traced; v35 rule 2 holds).
8. **Other views.** Plan and Elevation are camera modes of the same scene, so they show the copies as drawn; Measure hits the layer's outer box; Paint paints a pattern's materials all at once like a frame; the walker meets each layer as one box per run, `gap + cell.d + max push` deep, as rule 15 of v16. The Classic look and WebGL draw the same copies with their materials; Classic uses the drawn finishes.
9. **Bounced light.** (BVH study `scratchpad\v36\bvh-split.md`; DECISIONS "BVH study".) (a) A single-material mesh's BVH is built with one root (`indirect: true`, no groups; the build cache keyed by geometry and that option); multi-material meshes keep today's build. (b) The light sees a same-count edit: `meshSignature` and `meshKey` include `instanceMatrix.version` and `instanceColor?.version`, and an instanced mesh's bounds are recomputed when they change. (c) `refreshSurfaces` and `refreshGlass` do work only when a material, instance colour or layer version changed. Pattern copies are traced as real geometry up to `PATTERN_COPIES_MAX`; no slab stand-in. Targets, measured on the 40-room house and the Optical Glass House with 10 000 and 20 000 copies on the house's own walls: an edit elsewhere blocks under 100 ms, a facade edit under 250 ms, steady p95 within 5 ms of the same house without facades, and the probes' light unchanged for houses without pattern facades (grab grids within reload noise). A variation slider being dragged updates the drawing at once and Bounced light on release.

### The card and the editor (tracks C and D)

10. **Facade picker.** Per side, "Facade: None" plus presets in groups: Old (Louvres ↕, Louvres ↔, Screen, Boards), Brick (Sawtooth, Wave, Hit-and-miss, Stack), Shade (Fins, Slats, Terracotta rods, Perforated, Mesh), Relief (Pyramid tiles, Diamond tiles, Glass blocks). Picking a preset replaces that side's layer (one undo step). Each preset's numbers are given in the track C brief, sized from RESEARCH-FACADE.md. The Wave preset pushes at most 50 mm (not the brief's 90 mm), so no preset raises its own "Hard to build" hint (DECISIONS "v36 tracks A-D merged").
11. **Pattern card.** Fit (Fixed size / Stretch to fit / Count), joints, row and column offset, offsets, At openings (Skip / Cut), Band (Whole face / Band with four numbers, plus handles on the face in 3D), Gap, the rule stack (add, remove, reorder; each rule: property, driver and its numbers, min, max, ease), "Edit cell". Point and curve drivers are placed by clicking on the face in 3D (a curve: click points, Enter or double-click ends); their handles drag. Image: "Choose image…" reads a file, shrinks it to at most 64 × 64 greyscale, stores it. Counts line: copies, and the warnings of rules 3, 7 and 9.
12. **Hints and warnings** (soft, never blocking): the card names the face's compass direction from the site's latitude and north and, for a shade preset on the wrong face, one line ("West face: vertical fins suit"); a turn rule beyond ±20° on brick or a push beyond half the cell depth says "Hard to build: …".
13. **Cell editor.** "Edit cell" opens an isolated view (the house hidden, its own camera) with the cell's box, a sample face, the repeat faded around it (Show / Hide), and the part list. Parts are added (Box, Wedge, Cylinder, Prism with a drawn outline, Panel, Mesh), selected by click, moved, turned and sized with a gizmo and typed numbers (typed values settle on Enter or leaving the field). Each finished change is one undo step in the house's history. Done (or Esc) returns. The editor shares the house's material and finish swatches. "Save cell" keeps it in the browser's parts list; "Place cell" loads one.

### Hosts and materials (track E)

14. **Freestanding screen.** A railing kind `'screen'`: a polyline drawn as railings are, height up to `SCREEN_MAX = 6`, carrying one `facade` pattern (both faces see the same copies). It travels everywhere railings travel (SPEC v15/v18 per-kind sites). Its post and rails are not drawn; only the pattern. As built (track E2, DECISIONS "v36 E2"): offered last among the railing kinds, 2.4 m and the Slats preset when made or when a railing turns into one; the line unfolded is one face, laid out once, each segment drawing its stretch and a copy crossing a joint cut on both sides; cells centred on the line; the walker, pick and outer boxes enclose copies pushed out and pushed back (`cell.d + 2 × max |push|`); an invisible pick box per segment keeps an empty cell selectable; the cut cap counts over the whole line; a screen of no length is refused. Its picker has no "None" and no Old presets; Gap, At openings and the compass hint are hidden.
15. **Materials.** Drawn finishes for terracotta, corten, aluminium, timber slat and GRC, in the New and Classic looks, sized in world metres like today's finishes; brick, concrete and painted reuse today's; glass is the New glass.

### Not in v36

Folded, Voronoi, diagrid, kinetic and planted facades; a sun-exposure driver; radial and true hex layouts; balcony infill; pattern facades on curved walls (the layer is not drawn there and the card says "Straight walls only"); a return round a corner; traced glass in cells.

## Glass lens: patterned glass bends by distance (the user's yes, 2026-12-17)

Why: DECISIONS "Glass lens". Words: the **straight-through pixel** is where the pane is drawn; the **exit ray** is the view ray bent in at the pattern's normal and out at the pane's flat back face; the **distance behind** is how far the opaque scene lies behind the pane along the view ray.

1. **Which glass.** New look, glass drawn through the transmission path (SPEC v21 R4: a pattern, or roughness above 0.3), on openings, railings and glass units alike. Clear glass (R3), Classic, Plan and Elevation draw exactly as today. Traced glass is unchanged (it traces clear glass only; a traced ray crossing patterned glass passes through with its tint, as today).
2. **Bend by direction.** The background is sampled where the exit ray reaches the distance behind. A pane with no pattern (frosted) has its normal equal to its face, so its exit ray is the view ray and it samples straight through at any angle: frosted glass blurs as today and shifts nothing.
3. **Distance, WebGPU.** From the viewport depth at the straight-through pixel, then read again once where the bent ray lands. Where the landing point or the pixel finally read lies nearer than the pane (something in front of the glass), or either is off screen, the sample is the straight-through pixel. Nothing behind (sky): the distance is capped at `LENS_MAX_BEHIND`. The depth must be declared multisampled or not, so a lens glass's shader key includes the drawing target's sample count (`glassLensSamples`) and each count reads its own depth copy.
4. **Distance, WebGL.** No readable depth (three's transmission target): a fixed `LENS_FIXED_BEHIND`, tuned so the Optical Glass House screen reads like the WebGPU one at 7 m.
5. **One image per block.** A block glass (`glass.block`) carries a per-block lens term computed in the shader from the block's place in the glass's metric UVs, not from the mipmapped normal map, so it holds from the street: the face of each block bends the exit ray in proportion to the distance from the block's centre (a soft lens), plus a small fixed tilt per block (seeded by the block's index, the same every frame), fading the in-block part where a block covers too few pixels to show it without shimmer. Constants tuned against the 2026-12-07 photo from the street, 7 m and 1.5 m; live dev knobs while tuning only, removed before merge. Built: curvature 0.62 per m, tilt 0.05 (not faded: it applies at every distance), in-block fade from 3 to 6 px per course; pattern strengths ribs 0.02, hammered 0.02, blocks 0.3 (lens.ts `LENS_START`).
6. **Ribs and hammered** follow rule 2 with their normal maps; their strengths are re-tuned so a rib or dimple reads as a lens, not a scramble.
7. **Blur.** Roughness blurs the sample as today (three's mip level from roughness and ior).
8. **Unchanged.** Saves (no format change); R7, one material per distinct glass value and one texture per pattern; R8 draw calls; materials keyed as today plus a mark that keeps the lens shaders apart; works with Bounced light Off and On (composes with its physical node class; its compile-ahead copies key as the glass does); no new dependency.
9. **Budget.** On the Optical Glass House at 7 m, New, WebGPU, Bounced light Off, the median frame time stays within 10% of today's (measured both sides).

Right when: from the street the screen reads as a mosaic like the photo; at 7 m the garden behind it is broken into one image per block; at 1.5 m a block shows something recognisable; nothing in front of the glass is pulled into it; frosted glass seen at an angle shifts nothing; Bounced light On and Off both draw it; the budget holds; all checks pass.

## v38: facades on curves and round corners (the user's answers, 2026-12-18)

Why: DECISIONS "Facade round 4" to "round 6" (Q1–Q15) and the intent record the user said yes to ("Yes, build it"). Built in three parts, each tested, reviewed, merged and (with the user's yes) pushed on its own: A screens along a curve, B pattern facades on curved walls, C wrapping round a corner.

Words: a face's **line** is the plan line its cells' backs stand on (Q11): a wall side's face moved out by the layer's gap, or a screen's own polyline (its cells centred on it, as v36). **Face metres** run along the line, x from its start, y up from its bottom. A **joint** is where copies are cut across the line: on a screen a bend over `RAILING_CORNER_TURN` (10°) between two segments, in a wrap the boundary between two walls. A **stretch** is the line between joints. A **wrap** is one pattern laid out across the same-side faces of walls joined end to end.

### Common rules

1. **Laid out flat, drawn on the line.** A face is laid out by placeCopies in face metres as in v36 (unchanged). Each copy is drawn flat (Q5): its own frame is put at the point of the line under the copy's centre, along the line's tangent there, out of the face; push, turn and tilt act in that frame. A straight stretch is drawn with one frame, so its copies and matrices are v36's. A bend inside a stretch cuts nothing. A copy crossing a joint is cut on each side, perpendicular to its face (as v36 cuts a screen's joints); each side places it by that side's line carried straight on past its end along its end tangent, so the two halves meet on the line at the joint.
2. **Rays.** On a bent stretch the outer boxes (Measure, picking, the brush) are split along x, at most `CURVE_PIECE` (0.25 m) each (a screen: one per segment), each flat at its middle.
3. **Hard to build** (Q10, soft, never blocking, in the card's hints): where flat copies on the concave side of a curve meet their neighbours, "Hard to build: cells meet on the inside of the curve"; at an inside corner of a wrap, "Hard to build: cells meet at an inside corner". On the convex side the wedge gaps are allowed and say nothing.
4. **Unchanged** (pinned by golden tests taken before any change, from main f774d35): straight walls' pattern copies and their world matrices, square-cornered screens' copies and world matrices, and the older kinds (louvres, screen, boards) on curved walls, which keep measuring the centre line (Q6). Parts A and B change no save.

### Part A: screens along a curve

5. **Stretches.** A screen's line is cut into stretches at every bend over `RAILING_CORNER_TURN` between consecutive segments (the angle as railings measure it; segments of no length left out, as v36). The face is still laid out once over the whole unfolded line; it is judged per stretch (windowedLayout's windows are the stretches, not the segments), so the cut cap still counts over the whole line; each stretch is one PatternFace.
6. **The tangent on a bent stretch.** Each segment keeps its own direction, except within half the shorter of the two segments either side of a node inside the stretch, where it turns evenly (with arc length) to the mean of the two segments' directions at the node; so on an evenly sampled curve it turns evenly all along, and a long straight beside a curve keeps its direction but for its last few centimetres. At the stretch's two ends it is the end segment's own direction. The point under a copy's centre lies on the polyline. Known limit (v38 A review): a cut copy reaching past both ends of a stretch (a stretch shorter than the cell, between two corners) is placed by its centre, so its piece can miss its neighbours' on the line by a few millimetres.
7. **The card** counts per stretch (hostWindows gives the stretches). The pick boxes (one per segment), the walker boxes and the card's handles (one piece per segment) are unchanged.

Right when (A): on the balcony line (a 1.5 m straight, then a quarter circle of 2 m radius tangent to it, 2.4 m high) a screen cuts no more copies than on a straight line of the same length, plus the copies cut where a stretch ends (measured before: Wave 496 of 688, Glass blocks 192 of 276, Terracotta rods 60 of 60; on the straight line 32, 0, 0); a square-cornered screen equals the golden; one PatternFace per stretch.

### Part B: pattern facades on curved walls

8. **The face of a curved wall side.** Its line is the side's arc moved out by the gap: radius `R_line` = the centre line's radius plus (convex side) or minus (concave side) that side's half-thickness and the gap; x = 0 on the radius through the wall's start node; length `|sweep| · R_line`; height as v36 (bottom to wallTop). An opening's outline is mapped from the centre line (it is swept along the centre line, bentOpening) by `R_line / R_centre`. A concave line of radius 1 cm or less has no face (nothing drawn, the card says why).
9. **Drawing.** The line is the true arc (not sampled). "Cut" at openings cuts in face metres and is then placed with its copy (rule 1); band, drivers and image work in face metres. The walker meets the outer boxes split into pieces of at most `CURVE_PIECE` along the centre line, each a plan quadrilateral between the face and the layer's depth. Picking meets the same boxes stood flat on the line, one per `CURVE_PIECE` of it and at most 10° of its turn (v38 B review: a very tight line still bends). A left face's copies stand under its mirror, as on a straight wall, so each copy's own frame keeps its hand (three turns faces round only for a mirrored object).
10. **The card.** "Straight walls only" goes; the card's handles and click-to-place work on a curved face, one flat piece (its chord) per `CURVE_PIECE` along the line and at most 10° of its turn, the handles standing on the line. A face curving too tightly (rule 8) says "This face curves too tightly to carry a pattern". The compass hint uses the face's direction at its middle.

Right when (B): a cell keeps its size and pitch all along a curved wall on either side (copies' centres `pitch` apart along the line); openings cut or skipped as on a straight wall; the older kinds on curved walls equal the golden.

### Part C: wrapping round a corner (save v23)

11. **Where a wrap goes** (Q12). From a face, through each wall end where exactly two walls meet end to end, on to the other wall's face on the same side of the line walked (its left or right, by whether it runs on or back); it stops at a T (three or more walls meeting, or an end on another wall's middle), a free end, a wall standing at another base (bottoms differing over 1 mm), another level, or a face already in another wrap. A closed ring wraps all round; its seam falls at the start of the wall where the wrap was switched on, and an open chain starts at its free end (Q13 defaults).
12. **Storage.** `Facade.wrap?: { id: string; at: number; back: boolean }` on every face of a wrap, the same pattern stored whole on each. `at` is the wrap's face metres at the point of this face's line beside the wall's start node (its end node when `back`), and `back` says the wrap runs b → a along this wall. So no copy moves when walls of the wrap come or go: only where each face's stretch ends changes (Q14 defaults). Save v23: versions 1–22 load unchanged; `wrap` is read only from v23 (an id of 1–64 characters, a finite `at`, a boolean `back`; anything else drops the wrap and the face keeps its pattern).
13. **Layout.** The wrap's face runs from its earliest stretch start to its latest stretch end; columns stay anchored at wrap x = 0 however far it reaches (with Fit stretch or Count the layout refits to the wrap's length, as a wall's does when it changes length); its height is its tallest face's; its openings are every face's, mapped by their `at` and `back`; band and drivers are in wrap metres. Laid out once, judged per face (each face's stretch is a window; the cut cap counts over the wrap). Each face draws its stretch on its own line (straight, or an arc by rule 8) up to its own top.
14. **Where a face's stretch ends.** At a joint with another face of the wrap: where the two lines meet (two lines, a line and a circle, or two circles; the meeting nearest the shared node); where they meet tangent or run parallel (a straight run, a thickness step) at the shared node's point on each line. At a free end or a stop: at the wall's end. Copies crossing a joint are cut on both sides (rule 1).
15. **The switch** (Q13). "Wrap round corners" in a wall face's pattern card, off by default (screens have none). On: every face of the chain from this face (rule 11) gets this face's pattern and the wrap, replacing theirs, one undo step; `at` and `back` set from the chain. Off: every face of the wrap keeps the pattern, unwrapped, laid out from its own start (copies may move). A face beside a wrap with the switch turned on joins that wrap (its `at` follows on from its neighbour's).
16. **Edits.** Any change to the pattern of a face in a wrap (card, cell editor, brush, preset, handles) writes it to every face of the wrap, one undo step. Choosing None or an older kind on one face takes that face out of the wrap.
17. **Re-forming** (Q14). After every edit, each wrap's faces are grouped into runs still joined by rule 11: the run with the most faces (a tie: the one holding the lowest wall id) keeps the id; each other run of two or more faces gets a new id; a lone face drops the wrap and keeps its pattern, laid out from its own start. A split wall's halves both stay in the wrap (each its own `at`). Copy, clipboard and saved parts give the new walls the pattern unwrapped; a repeat's copies of a wrap's faces are drawn in each copy as a wrap of their own, laid out as the original (built in C2: a repeated wall looks as the wall it copies). A move, turn or mirror carries the wrap with its faces (a mirror runs it the other way along each wall); faces carried off from the rest re-form as after any edit.
18. **Everywhere.** The walker, picking, Measure, Plan and Elevation, Bounced light, Classic and WebGL behave on a wrap as on its faces alone.

Defaults decided while building C (gaps in rules 11–18, the advisor's review; told to the user):

19. **Where a run's copies anchor.** After every edit each run of a wrap (rule 17) works its faces' `at` out again through each joint (rule 14), so the pattern never jumps at a joint, and keeps them where most of its faces already stand (a tie: its first face's; an open run's first face is at its start, a ring's is the one whose `at` is least, the seam's). So walls that come or go, or move, leave the copies on the most faces where they were: deleting a wall of a ring opens it there and moves only the faces between the gap and the old seam on its shorter side, a split wall's pieces each keep their copies (each piece's `at` is its own start's), and a joint that moves carries along the copies on the fewer faces beside it (a tie: those after the run's first face).
20. **What a wrap shares.** Every face holds the whole layer (kind, gap, finish, pattern) apart from its own `at` and `back`; the gap moves the line, so it is shared.
21. **Leaving a wrap.** A face that leaves one (the switch off, cut off alone, pasted, copied into the parts list) keeps the pattern measured from its own start: band, points and curves move from wrap metres to its own (mirrored on a face the wrap ran back along), a wave's phase with them; noise and images may move. A face joining one (the switch on) brings its own pattern into wrap metres the same way, the switched face running forward (the chain is walked from its start node's side).
22. **Turning the switch on** walks the chain in the switched face's own direction (a → b), so that face never runs back; an open chain starts at its free end on that side (rule 11), a ring at the switched wall's start.
23. **Writers.** Every writer of a face's pattern layer keeps its `wrap` when the new layer is still a pattern (a preset picked on a wrapped face stays wrapped); one commit's change to a wrapped face is copied to every face of its wrap before the wraps are re-formed (rule 16).

Right when (C): a Wave wrapped round an L and round a box runs round the corners without a jump; deleting or splitting a wall of a wrap moves no copy on the walls that stay; a v22 save loads unchanged and a v23 save round-trips its wraps.

## v39: curved voids (the user's answers, 2026-12-18)

The user's answers Q9–Q13 are in DECISIONS "v39 curved voids and v40 Poly Haven texture catalog". The orchestrator's own calls are marked (orchestrator).

1. **Storage.** `Void.bulges?: number[]`, one per edge (edge i runs `nodes[i]` → `nodes[(i + 1) % n]`), the same meaning and sign as `Wall.bulge` and `FloorShape.bulges`; absent = every edge straight, and written only while one is bent. A void is 3 or more points, or exactly 2 points joined by two curved edges (a round void). Save v24: versions 1–23 load unchanged and a void in them still needs 3 points; from v24 `bulges` is read as a floor's is (one finite number per point), and a 2-point void needs both bulges non-zero and of one sign, so its two edges bow apart (the reviewer's lens, 0.6 and -0.6, has no area).
2. **One outline.** Every reader of a void's outline goes through `floorOutline` (the nodes themselves, the same array, while every edge is straight): the slab hole, the pick surface, the selected outline, the drag fill, box select, the group ghost, the clipboard's points on the lot, the other-holes test of every railing (voids and stair holes), and the walker (through the slabs). Object snapping offers a curved edge's middle, as a floor's (v19).
3. **Bending.** In edit mode each edge of the selected void has a bend handle at its middle, exactly as a floor's (v19 rule 6): the drag bends the edge, at most a half circle and held on the lot; a bend that would make the outline cross itself is refused (drawn red while held, toasted on release, nothing committed); a double-click straightens; one commit "Bend void edge". A round void has no bend handles: it stays round, and its points resize it (orchestrator, as rule 5). **Snap (orchestrator, from Q12):** while bending, when both ends of the edge lie within 0.1 m of a curved wall's centre-line circle (a wall of the void's level or the level below) and the edge's middle, as the pointer bends it, comes within 0.3 m of that wall, the bend takes the circle: the arc through the edge's two ends and the point where the circle crosses the edge's middle line nearest the pointer (within 0.3 m of it), at most a half circle; with both ends on the circle it is the circle itself, and ends off it leave the arc off by about as much (phase 2 review: an arc of the circle's radius through ends 8 cm off stood 26 cm off mid-way on a 150° edge). The nearest such wall wins; Ctrl turns it off, as object snapping. Points off the wall's line by more than the slab's 2 cm along-reach leave the hole's edge on the arc, as a straight void's edge off a wall does.
4. **Points.** Dragging a point keeps its two edges' bulges, each held to the new chord's half circle and to the lot (`moveFloorNode`). Adding a point on a curved edge keeps the circle (both halves on it). Removing a point joins its two edges into one straight edge at the earlier index; a round void can't lose a point ("A shape needs at least 3 points"). A round void stays round when one of its points is dragged (both half circles follow the new chord).
5. **Side arrows** pull a curved edge keeping its bulge, as a floor's. A round void has no side arrows (as a round roof outline); its points resize it in edit mode (orchestrator).
6. **Groups and copies.** Move and turn carry the bulges; a mirror renumbers them with the edges, as a floor's; copy, paste, duplicate, parts and repeats keep them; mirroring twice gives back the same void.
7. **The slab hole** is the curved outline. Along a wall of the level below, curved or straight, the hole reaches the wall's far face (v12): a piece of a curved edge runs along a curved wall when it lies within the slab's along-reach (2 cm) of the wall's centre-line circle, inside the wall's arc. Which face is far is judged by the wall's chord, as before: right at every point, since no arc is more than a half circle (checked with walls set off their line).
8. **The railing** on a curved edge follows the arc: the top rail and the glass bend smoothly (drawn in short straight pieces, the rail's pieces lengthened to close their outer joints), with posts spaced equally along the arc at most 1.2 m apart, each turned to the curve. A stretch of a curved edge within 10 cm of a curved wall's own arc (a wall of the void's level) and beside it, not past its ends (as a straight edge's cut stops at a straight wall's end; review), and near parallel to it (the sine of the angle between them at most 0.1, orchestrator), runs along it: no railing there. A straight edge is never along a curved wall nor a curved edge along a straight one. The guard (floor beyond, no other hole just past the edge) is tested along the arc. The railing round a stair's hole is unchanged. **Pieces (orchestrator, measured):** the fewest equal steps whose middles stand at most 5 mm inside the arc (`RAIL_SAG`) and that turn at most 15° each (`RAIL_TURN`), a whole number in each bay: a round void of 1 m radius is 36 pieces, of 0.25 m 24 (not the wall curve's 3° sampling, which made it 120: each piece is a mesh, and three such voids took a WebGL frame from 1.5 to 19.5 ms on an RTX 3060, 2.4 ms on WebGPU against 0.5). With the step, three 1 m round voids measure 6.8 ms on WebGL, 0.9 ms on WebGPU, and the bounce light's traced meshes 159 against 411. Drawing a curved run's pieces as instances is the next step if that is too much. A run bowed less than an arc can be (1e-6 m, walls/planar `TOLERANCE`), such as a few guarded centimetres of a gently bowed edge, is drawn and walked straight, as the slab draws it (review: it threw in the railing's drawing).
9. **The walker** meets a curved railing along its arc (a blocker per drawn piece) and can't step into a curved hole.
10. **Circle mode.** The floor tool's Void mode gets a "Shape" choice: Points (as today, the default) or Circle, kept for the page. In Circle the first click sets the centre and the second a point on the edge, both snapped as points are (Ctrl off); the void is 2 points, the centre plus and minus the radius towards the second click, both edges half circles. After the first click the circle follows the cursor; Escape or Backspace drops the centre. Refused with a toast: on the ground (as today), a radius under 0.25 m ("A round void needs a radius of at least 0.25 m"), a circle off the lot. One commit "Add void".

Right when: a v23 save, the user's house and the reference houses draw exactly as main (fingerprints equal); bends and round voids round-trip through a v24 save; mirror twice, move, turn, copy, repeat and undo each give back the same house; a bend stops at the last valid outline; a curved edge along a curved wall below leaves no slab on the wall and has no railing; the walker can't enter a curved hole or pass its railing; typecheck, lint, tests and build pass; checked in the browser in New, Classic and WebGL.

## v40: Poly Haven texture catalog (the user's answers, 2026-12-18; DECISIONS "v40")

Building: a "Poly Haven textures" panel opened from every finish card; a picked texture drawn at real size, untinted, in the New look on both renderers; save v25. Not building: parallax (held by the user), HDRIs, models, maps above 1k, true displacement, ambient-occlusion or metal maps, brightness matching against drawn finishes, keeping downloads beyond the browser's own cache.

1. **The list.** `src/features/catalog/catalog.json`, written by `scripts/polyhaven-snapshot.mjs` and refreshed by running it again (it is not run by the build). One entry per Poly Haven texture, and one per colour version for a texture that comes only in versions (`<slug>:<version>`, named "<name>, colour <n>"), sorted by id:
   `{ id, name, categories, tags, size: [x, y] (metres one copy covers, from Poly Haven's dimensions in mm), mean: [r, g, b] (the 1k colour JPG's exact mean, linear), files: [colour, normal, roughness] (paths under https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/) }`.
   An entry with no 1k JPG for any of its three maps is left out (none on 2026-12-18). The script asks Poly Haven one request at a time with the client name "texture-fetch", keeps what it fetched in `.cache/polyhaven/` (not committed) so a refresh downloads only new textures, and decodes JPEGs in Chromium through playwright-core (as `photo-normalise.mjs`). The list is loaded on demand: the first time the panel opens or a house with a texture is drawn in New.
2. **Save v25.** A finish may carry `texture: { id, scale, turn }`: `id` a catalog id (lower-case letters, digits and `_`, an optional `:<version>` of the same, at most 80 characters), `scale` 0.1–10, `turn` 0–3 quarter turns. Every finish reader in the save reads it (the one `finish()` reader); a v24 or older file has none and loads unchanged; a malformed texture fails the load as any malformed field does. An id the list does not hold is kept and draws as rule 5's fallback. Copies keep the texture (clipboard, mirror, repeats, wraps, joins): code that rebuilds a finish field by field keeps it, and code that compares two finishes compares the texture too.
3. **Picking.** Every card that edits finishes through the shared picker (`FinishPicker`) gets a Texture row under Colour: "Choose…" opens the panel for that part. Picking commits "<Part> texture" with `{ id, scale: 1, turn: 0 }` and the colour set to the texture's mean as `#rrggbb` (sRGB, rounded), without adding it to the recent custom colours; the kind stays. While a texture is on, the card shows it in place of the Finish and Colour rows: its thumbnail, its name, Scale (a number field, 0.1–10, committed on change as "<Part> texture scale"), "Turn 90°" ("<Part> texture turn") and Remove ("<Part> texture removed"), which leaves the kind and the colour. The floor tool keeps to kind and colour; the paint brush paints a texture since v41 (below), and a brush without one gives a textured part its finish without a texture.
4. **The cap.** A house holds at most 16 different texture ids (every finish of every level). Picking a 17th is refused with the toast "This house uses 16 Poly Haven textures, the most it can hold. Remove one to add another." Picking an id the house already uses is always allowed, at any scale or turn, and so is a pick that leaves the house at 16 or fewer (a part trading its texture, the only use of one id, for another). A house that holds more (pasted in, or a hand-edited file) loads; the first 16 ids in id order are drawn, the rest draw as rule 5's fallback, and their cards say "Not drawn: this house uses more than 16 textures".
5. **Drawing.** In New a textured finish draws its colour, normal and roughness maps, untinted, one copy covering `size × scale` metres (Scale 2 draws it twice as big), turned `turn` quarter turns, on every surface whose UVs are in metres (all of them, trial). Until its maps arrive it draws flat in its colour (the mean). It draws its kind in its colour, as today, in Classic, in Plan and Elevation, for an id the list does not hold, beyond the cap, on a facade screen or pattern (their Facade card has no Texture row; a layer or railing made a screen or pattern drops its texture, which undo brings back), and when a download fails (one console warning per id, not asked again this page). A picked texture draws whatever the Photo textures setting says; the v31 photo kinds are unchanged. Louvres, boards and roof beams take textures, but they are boxes whose every face runs 0–1 in UVs, so there each face shows the same part of a copy, stretched to the face whatever its size, as the trim's drawn grain already is (END-LIST).
6. **Maps.** Each id's three maps are fetched once a page, only from `dl.polyhaven.org`, by URLs built from the list (a save gives only the id), decoded and its normal map re-centred (the one rotation taking the mean unit normal to +Z, as `photo-normalise.mjs`) off the main thread, within a pixel budget: colour and normal maps at most 1024² pixels, roughness at most 512², a bigger map drawn smaller with its shape kept (a square set is then 12 MiB on the GPU with mipmaps). Once here, the maps go on the GPU one a frame, then an id's materials take them one material a frame, in slots already there (the material was made with 1 px stand-ins with the maps' sampler settings), so arrival makes no new shader. One GPU copy per id on both renderers, whatever the scales and turns: on WebGPU the scale and turn are in the material's nodes, on WebGL the materials' textures share one source. An id that leaves the house (every finish that had it removed, undone or painted over) has its maps freed at once; using it again fetches it again (the browser's cache keeps the files 4 hours).
7. **Bounced light** reads a textured surface's colour as the list's mean (linear). **Compiled ahead:** where a material taking its texture would build its shaders in the frame (with Bounced light On on WebGPU, and on WebGL), it draws its kind meanwhile (the same shader as the finish untextured) while copies of the meshes wearing it compile ahead (with Bounced light, through its own compile ahead, probes included), then takes its texture, one material a frame; its download runs meanwhile. This covers a pick, undo and redo, paste and a loaded house alike. Opening the panel compiles the selected part's shapes ahead, so a pick from it waits only a frame or two. A selected part whose texture is already here takes it at once (selecting never shows the kind). On WebGPU with Bounced light Off nothing waits.
8. **The panel.** Titled "Poly Haven textures" (the credit the API's terms ask for). A search field (every word must appear in the name or the tags, any case); category chips, All first, then the categories by how many textures they hold, opening on the part's own (wall → "wall", floor → "floor", roof → "roofing", the rest → All); "Used in this house" first when the house has any; a grid of thumbnails, each loaded only when scrolled into view (`cdn.polyhaven.com/asset_img/thumbs/<slug>.png?width=128&height=128&quality=70&format=webp`), with its name. Picking closes it; Escape, × and the row's button again close it; focus then goes back to the row's button. Keys pressed in it stay there (a letter or Delete on a chip or tile does not reach the house's shortcuts); Ctrl, ⌘ and Alt combinations (undo, redo) go on. It sits beside the card that opened it (the options card, or a level's card for its slab edge), and covers the card under 760 px wide. It works in either look (Classic draws the kind).
9. **Quiet when unused.** A house with no texture and the panel closed contacts Poly Haven not at all and draws exactly as main (fingerprints equal), in both looks and on both renderers.

Right when: any listed texture can be picked from any finish card and draws at real size in New on WebGPU and WebGL; no frame over 50 ms when maps arrive, nor on the first pick with Bounced light On; zero WebGPU pipeline errors over loads and switches; 16 textures at or under 256 MB of GPU memory on both renderers, all given back on removal (on WebGPU the allocator may keep a bounded pool that later textures reuse: at most 53 MB measured), one texture at four scales and turns no more than one, and 30 textures tried in a row on one part ending with one loaded; old saves, the user's house and the reference houses draw exactly as main; typecheck, lint, tests and build pass; checked in the browser in New, Classic and WebGL.

## v41: the texture brush (the user's answers, 2026-12-18; DECISIONS "v41")

Building: the Paint tool's brush carries a Poly Haven texture. Not building: an eraser that takes only textures off, painting furniture or standalone railings, a preview of the texture before the click, parallax. The save format stays v25.

1. **The row.** The Paint card gets a Texture row under Colour, above "Colour only": "Choose…" opens the "Poly Haven textures" panel (v40 rule 8) for the brush, on "Used in this house" when the house uses any listed texture, else All. Opening it compiles nothing ahead. A pick loads the texture into the brush at scale 1 and no turn, its colour the list's mean (`#rrggbb`, as v40 rule 3), and closes the panel: nothing is committed, and the brush keeps its own kind and colour apart. Focus goes back to the row's button.
2. **The card with a texture.** While the brush holds one, the row stands in place of the Finish tiles and the Colour row, and "Colour only" is hidden: the texture's thumbnail and name (which open the panel again), Scale (a number field, 0.1–10, as the cards), "Turn 90°" and Remove. These change only the brush. Remove takes the texture off, and the brush paints its own kind and colour again.
3. **A stroke.** With a texture on the brush, a click or a drag gives every part it passes the texture at the brush's scale and turn, its colour the texture's colour, each part keeping its kind (shown in Classic, Plan and Elevation): one commit, "Paint N parts", as before; a part already wearing exactly that is no change. The texture's colour is not added to the recent colours. Joined shapes and rooms are painted as before (all members; two parts of one room share one record).
4. **Parts that take no texture.** A facade screen or pattern (a wall's layer, or a screen railing's pattern; v40 rule 5) is left exactly as it is by a texture stroke and not filled while the stroke is made; the label by the pointer adds "· no texture" ("Facade · Side A · no texture"). Furniture, railings other than screens and locked objects stay outside the brush as before.
5. **The cap.** Loading a texture into the brush is never refused. A stroke that would leave the house holding more than 16 ids (v40 rule 4) commits nothing and shows the cap's toast; an id the house uses already is always allowed, and so is a stroke over the only use of another id.
6. **Pick-up.** Alt-click (or Alt held) on a textured part loads its kind, colour and texture with its scale and turn; on a part without a texture (or a pattern, which gives only its colour) it takes the brush's texture off. An unset part's stand-in (a slab edge showing the ceiling below) is picked up untextured, as its card shows it.
7. **Without a texture** the brush is as before: a stroke paints kind and colour, and takes a texture off a part it paints.

Right when: one stroke textures walls, floors, roofs, rooms, slab edges, columns, stairs, doors and frames, and shapes, drawn in New on WebGPU and WebGL; pick-up round-trips the texture with its scale and turn; a 17th id is refused with no commit; screens and patterns untouched; a brush without a texture behaves as before (the brush tests pass); a house without textures stays quiet (fingerprints equal main); no long frames beyond v40's; typecheck, lint, tests and build pass; checked in the browser.


## v42: the connected house (the user's answers, 2026-12-19; DECISIONS "v42 round 2")

Building, in five phases, each test-first with a reviewer: the fit rule and the fit check (phase 1), snapping (2), railings (3), paint on wall ends and tops (4), older saves' points moved onto wall lines (5, save v26). Not building: a sloped roof against a taller wall, linked roofs, one-click roofing, the pitch handle, the one texture picker, tool names (part 2, its own round); columns, stairs and furniture following walls; the v37 bar; old railings and roofs linking to an edge by themselves.

### Phase 1: parts meet the walls and each other

1. **F1 The fit check** (`src/dev/fitCheck.ts`, dev only). It reads the drawn scene (walls, floors, rooms' floors, slabs and ceilings, roofs and railings; furniture, openings, voids' helpers and scenery left out) and reports: a **ledge**, where a part's underside rests on a wall's top (within 5 mm) but leaves more than 1 mm of that top bare, along the wall less one thickness at each end; a **near miss**, where a drawn floor (a roof's overhang and a room slab's walls are their own) carries past a wall's face and ends more than 5 mm and at most 8 cm past it; a **shared plane**, where two parts' horizontal surfaces facing the same way lie within 2.5 mm in height over more than 1 cm² not hidden in a wall (a wall hides what lies within 2.5 mm of its height span over its footprint, carried past its ends by its reach); a **gap**, where two parts' tops within 5 mm in height leave a sliver up to 15 cm with no wall in it. Flush is 0–5 mm past a face. It runs on the user's houses on this PC only; their results never go into the repo.
2. **F2 Edges over the walls below.** A drawn floor on an upper level whose edge (or a stretch of it) runs along a wall of the level below (within 2 cm and 3°, as a slab's edge) reaches that wall's face away from the floor, plus SLAB_PROUD (2 mm), as the level's slab does along its own walls. A curved edge along a curved wall does the same chord by chord (v19 rule 6 now holds only on its own level). Where a wall ends part way along an edge, the edge steps there. What is drawn and what is walked on agree (`drawnOutline`). Ground floors and the own-level rule (v11) are unchanged.
   **F2b Through a free wall end.** An edge (of an upper level's flat drawn floor, or of a flat roof) that does not run along a wall but passes through a free wall end of a wall below it (F6; the end on the edge's line between its corners, at a corner or part way along, the wall more than 10° off the edge) reaches that end's face, plus SLAB_PROUD for a floor; a flat roof's overhang counts from there, as from a side face. The whole edge moves out, never a bump in it. A wall running away from the part (its body outside it, past the edge) changes nothing; a wall within ALONG_TURN (sine 0.05) of the edge is along it, so any wall turned further takes this rule. An end is free as the walls are drawn at the wall's top (its highest band: a tall wall rising past it meets it, a low wall does not); for a roof only walls reaching the roof count. An edge along a wall that ends free part way along it steps out at that end's face, not at its point. On a floor with curves only its straight edges do this, never a curve's chords (as a flat roof's curved edge does not). The fit check reports a free end whose reach is bare beside a part resting on the wall up to its end as a ledge ('end').
3. **F3 One floor per place upstairs.** An upper level's drawn floor that covers no room (a terrace, a balcony) is cut where the level's own slabs are: its edge meets the slab's edge instead of lying under it. One that covers a room (a finish patch on the slab) is drawn as a pad from the level's floor up to its own top, and where it passes the slabs, as a slab of its own under that pad (from a slab's thickness down to the level's floor): its underside never lies in a slab's. Rooms' slabs meet each other the same way: two rooms' slabs meet on the centre line of the wall between them; where both reach past every room (over an outer wall, at the junction) the earlier room (in the order the rooms are found) keeps that piece; a room nested in another has its whole slab cut out of the outer one's.
4. **F4 Overlapping floors at one height.** Of two drawn floors of one level whose tops are at one height, the later one (in the document) is drawn where they overlap and the earlier one is cut there.
5. **F5 A lower flat roof under the level above.** A flat roof whose underside lies at the height of the slab of the level above (from 2.5 mm under that slab's underside up to the level's floor plus AUTO_FLOOR_Y) is cut where that level's slabs or flat drawn floors are (F2's outlines). Of two flat roofs of one level on one base offset, the later one is drawn where they overlap and the earlier one is cut there (as F4). What is left may be several pieces, each with its holes; if the cut cannot be made the roof is drawn whole, with a warning. A pitched roof is part 2.
   **What cuts.** A hidden floor or roof cuts nothing (F3–F5). The level above cuts a roof only while that level is drawn (the level being worked on is not below it): working on the ground floor with the upper level hidden shows the whole roof. Each cut is worked out once per document and part (the document is cloned on every change); a part being dragged is worked out as its live shape.
6. **F6 Free wall ends.** A wall end that meets no other wall at that height reaches half the wall's thickness past its point, as a corner does: a wall from grid point to grid point covers both. Judged per height band (v13 bands): a tall wall above a low wall's top, or under a platform wall's bottom, is free there. Ends at a junction, including two walls carrying straight on, are cut as before. A wall ending against another's side without a shared point counts as free (the other wall hides the reach unless it is thinner).

Saved houses change on purpose: free ends are longer by half a wall; upstairs floors over walls below reach their faces, and floors and flat roofs whose edges pass through free wall ends reach those ends' faces (F2b); cut floors and roofs lose what lay under a slab or a later floor. The saved points never change in phase 1.

Right when (phase 1): the fit check finds on the user's houses (on this PC) no ledge, near miss, shared plane or gap that F2–F6 cover (left for phase 5: ones from points off a wall's line; named per house), and none on the 14 reference houses; the 4 × 4 room's upstairs floor reaches the outer faces on 4 of 4 edges; a single wall on the grid covers its grid points; typecheck, lint, tests and build pass; checked in the browser in New, Classic and WebGL.

### Phase 2: points catch the house (v42 round 2 Q4)

1. **S1 A wall's line catches along its whole length**, for every tool (floors, voids, roofs and free shapes too, not only walls), straight or curved (the nearest point of the arc; sliding along it, the grid point taken onto the arc). Sliding along a straight wall's line, the point stays between its ends; past them its line carries on as a dashed guide, as before. Where two curves cross (two curved walls, or a curved wall and a curved edge), the crossing wins as two lines' does.
2. **S2 The line beats a face.** Along a wall, whenever its line is in reach the line catches, even with a face nearer: a face catches only where the line is out of reach (zoomed in, or a pointer past the face). So at the usual zoom a point lands on the line, and F2 makes the edge meet the face. Where two lines in reach cross, the crossing wins, as before; faces take part only where no wall's line is in reach.
3. **S3 The level below.** On an upper level the walls of the level just below give the same catches as the level's own (ends, midpoints, lines, faces, guides), for every tool: a column's centre on their ends and its sides flush with their faces, a roof's outer face and curve catches too.
4. **S4 The parts' edges.** The edges of the level's floors, roofs and voids catch along them, straight or curved, as their corners do; a railing's points catch as corners and its runs as edges. Points beat lines (ends, then corners, then midpoints, as before); at one distance a wall's line beats a face, a face a part's edge, an edge a guide. Wall drawing (its own catches, v11) takes no faces and no parts.
5. **S5 The marker says what caught:** a dot on a wall end, a ring on a corner, a triangle on a midpoint, the wall's whole line (solid) on a wall's line, a short bar on a face, a short dashed bar on a part's edge, a long dashed line on a guide, an arc along a curve; where two lines cross, both. Each white shape has a dark outline (the app's ink, #3a3632), so it reads on a light wall top as on the grass.
6. **S6** Ctrl held, or the snap switch off: no catch, the grid (as v11).

Right when (phase 2): a floor drawn with the snapping over the 4 × 4 room and a balcony shows no problem in the fit check; points land on walls' lines along them, on the level below's walls upstairs, and on parts' edges; the marker shows each kind; typecheck, lint, tests and build pass.

### Phase 3: railings sit flush (v42 round 2 Q5, Q6)

1. **R1 The fit check sees railings** (it skipped instanced meshes, so it read none). For a solid railing it reports:
   - *step*: where a run lies over a wall of the level just below (both its points within half the wall and 1 cm of the wall's line, within ALONG_TURN of its direction), a side of its body more than 5 mm past that wall's face on that side (`proud`) or more than 1 mm short of it (`short`); where a run stands on no wall but by an edge of what it stands on (the tops at its foot), its outer side against that edge, the same way;
   - *notch*: at a corner, the crossing of the body's own outer sides (measured beside the corner) not covered by more than 1 mm;
   - *gap*: an end that meets a wall of its own level (its point within half that wall plus 2 cm of the wall's line, its run not along it) and stops more than 1 mm short of the wall's face.
   Before phase 3 it finds on a house of the user's a terrace railing's corner notches and its run inside the slab's edge (a free wall end grows that slab), and a hand-pointed railing proud of the wall below, its corners notched and its runs off the wall lines past the slab's edge.
2. **R2 A solid railing's body**, per run between two points:
   - over a wall whose top is at its foot (within 30 cm below; both its points over the wall's body, face to face, plus 1 cm, so an offset wall counts only on its body's side; along it): the wall's own faces, so it takes the wall's thickness and line;
   - else on an edge of a part whose top is at its foot (within 3 cm: the level's slab, a floor, a platform, a flat roof; the edge as that part is drawn, after F2–F6, curves by their chords; where two such edges lie in one line, the outermost): its outer face on that drawn edge, its body PARAPET_THICKNESS deep on the part's side;
   - else centred on its line, PARAPET_THICKNESS thick, as before.
3. **R3 Corners are mitred:** where two runs meet, each side of the body ends where that side's lines cross (a turn under 1° ends square). A corner sharper than the mitre can reach (the crossing more than three thicknesses out) ends square. A railing whose last point is its first mitres there too; a point twice in a row is one corner. A run shorter than its neighbours' mitres reach (a side would run backwards) ends square.
4. **R4 Ends stop against a wall's face:** an end that meets a wall of its own level (as R1) ends on that wall's near face, as far as a mitre may reach (three thicknesses) and never back past the run's other end (v43: nor past that side's other corner); any other end is square at its point. A run whose mitres would turn it inside out has the folding side's shared points on the turn's bisector, for both runs there, where neither run's side was placed by R2 and only if that brings the run right without folding a neighbour (v43); a run still inside out ends square.
5. **R5 The walker stops at the body as drawn** (the same outlines); pick, paint and the tool's ghost show it. The other kinds are unchanged.
6. **R6 One edge, one click:** the Railing tool gets an Edge mode beside Points. A click on an edge of a floor, platform or flat roof of the level (within reach, straight or curved) adds a railing of the chosen kind and height along the whole edge, linked to it (`along`: the part and its edge; save v26). It follows that edge: when the part's points or bends change, the railing's points are rewritten in the same step, and its base goes with the part's top when that moves. The link drops, leaving the railing as it is, when the part is deleted, is no longer a flat roof, is on another level, or its point count changes; and when the railing itself is placed, pasted or moved anywhere but on its edge (one of its points dragged, say). A paste carries the link to a pasted part, a mirror renumbers it as the part's overhangs. Edge mode also offers the flat roofs of the level below; the edge is picked on screen where it is drawn. Opening a save drops links to edges it lacks and links whose railing is off its edge, and moves nothing; opening an older save links nothing.
7. **R7 Roof Room mode on a drawn floor:** a click inside a floor or platform of the level that no closed room holds takes that floor's outline, bends included.

Right when (phase 3): the fit check reads railings and reports the user's solid railings before the change; after it, none on the user's houses except points off a wall's line (phase 5's), none on the reference houses, none on a scratch scene with an L-shaped solid railing over walls, one ending against a wall, one along a balcony's free edge and one standing free; a railing put on a curved balcony edge with one click follows a bend change; typecheck, lint, tests and build pass; checked in New, Classic and WebGL.

### Phase 4: paint on wall ends and tops (v42 round 2 Q8)

1. **P1 Two new parts of a wall:** its *ends* (both end faces, one finish) and its *top* (the face at its top, under a roof or open). Stored as `ends` and `top` on the wall when painted (save v26); absent, each wears the wall's outside face: the side with no room beside it (`outsideSide`); on a lone wall or a partition, side A. An end wears that side's finish at each height (a lower band's in the band), so two matching sides leave no white bar. A file before v26 paints none: its ends and tops now wear the outside face (no longer chalk).
2. **P2 Which faces:** an end is the face at the wall's a or b end (where a corner or junction does not hide it); the top is the face at the wall's top (the raised top of an "up to roof" wall included). Not ends or top: the jambs, sills and heads of openings, a recess's reveals (they keep what they wear today), the top of a lower height band under the next, Plan's section fill. Both ways a wall is drawn (boxes, prisms) name the same faces, and lay a texture on them in metres.
3. **P3 Painting them:** the brush paints each as a part of its own ("Wall · Ends", "Wall · Top"), a texture included; picking one up gives what it shows, its texture too. The wall's card has Ends and Top in its part switch, each with "Same as outside", lit while unpainted; clicking it clears the paint (one undo step). Unpainted, the card shows the outside face's own finish, texture and all, and a colour picked starts from it.
4. **P4 They travel with the wall** as its sides' finishes do: copied, pasted, mirrored, split and joined, turned round (a reversed wall keeps them: neither depends on direction).

### Phase 5: older saves' points onto wall lines (v42 round 2 Q9a)

1. **O1 Edges onto wall lines, whole.** When a house saved before v26 opens, each edge of a floor (platforms included), a void, a roof and a railing that runs along a wall moves onto that wall's line, both its ends together. An edge runs along a wall when its two ends and its middle lie within the wall's reach of the line: half its thickness, but at least 10 cm (ONTO_REACH_MIN; v42 round 3, the user's call), inclusive to a micrometre; a straight edge by a straight wall is no more than CROSS_TURN (0.05, a sine) off parallel; and it lies beside the wall itself for some of its length (not only beyond its end). Walls count on the part's level and the levels just below and above, straight or curved; of several walls an edge runs along, the nearest, and lines that lie on one another (a wall over a wall, walls end to end) are one line. An end where two such edges meet goes to where their lines cross (more than CROSS_TURN apart, within twice the reach); a point already on a wall's line stays on it. A curved edge moved along a curved wall takes the wall's bow, on the side it bowed before (never past a half circle). Points never move one by one: an edge with an end out of reach stays as it is, and so does a point none of whose edges runs along a wall. A part one of whose points would have nowhere to go (its lines do not meet), land on its neighbour, whose outline would cross itself, or one of whose curved edges would pass a half circle keeps all its points.
2. **O2 One step, a message, nothing written.** The move is one undo step ("Points onto wall lines") after the house opens, and a message gives the count ("3 points moved onto wall lines") with Undo, which undoes that step only (while it is the last; never another project's move). Opening still writes nothing: the stored house changes at the next edit, and until then a reload opens the old points and moves them again. An import is stored as it opens (v22 P5), so it stores the moved points at once. Undo puts the old points back and, as any undo, is stored: the move is then not made again. Paths: the tab's project at start, a project opened from Projects, an imported file. A file from v26 on, a clip, and a house opened without storage (tests, `?ref=`) move nothing.

Right when (phase 5): on the user's houses (on this PC), each opened from its older stored text, the points within reach move (listed per house, before and after) and the fit check is run again; Undo puts them back; nothing is stored until an edit (an import excepted); typecheck, lint, tests and build pass.
## v43: parts fuse like water (the user's answers, 2026-12-19; DECISIONS "v43 round 1", "v43 round 2")

Building, most certain first, each phase test-first with a reviewer: no more steps in floors (phase 1), solid railings that meet walls and floor edges (2), no line, gap, overlap or flicker where parts meet (3). Every part stays its own to click, paint, move and delete; stored points never change, only how parts are drawn. Not building: the smooth blend (END-LIST 21); closing the gap where a sloped roof stops short of a taller wall; joining columns, stairs, furniture, free shapes, bar railings or glass to solid parts (glass joins only glass).

Right when: the fit check finds no step and no seam on the user's houses (results on this PC) and the 14 reference houses, and no other finding above its baseline taken before v43 (named exceptions only); each of the user's three photos is found, matched to a part, and gone after, shown before and after, plus a railing meeting a wall, in New, Classic and WebGL; dragging a wall on the user's house holds at least 20 FPS; old saves load with their points unchanged; typecheck, lint, tests and build pass.

### Phase 1: no more steps (v43 round 2 Q3, Q4)

1. **S1 The step finding** (`src/dev/fitSteps.ts`, part of the fit check). A step is a jog in a floor's drawn outline: a piece from 1 mm to 0.5 m long whose neighbours run on the same way (within 45°) while it turns more than 45° off them, standing one side more than 1 mm out of the other. A jog within 20 cm of one in the floor's own outline (its points and curves) was drawn on purpose and is not one; nor is a jog inside or on (1 mm) another shown floor of its level at its height, which covers it, nor one with an end inside or on a wall rising through the level, SLAB_PROUD wider all round (W5's step into it; a jog that only crosses such a wall, both ends outside it, is one). Read from the outlines the app draws (`drawnOutline`), hidden floors left out.
2. **W1 Whole edge out.** An upstairs floor's edge (a straight edge, or a chord of a curve) that runs along a wall below for any part of its length (F2's 2 cm and 3°) moves out whole to that wall's face away from the floor, plus SLAB_PROUD; past where the wall stops or curves away it overhangs. Along several walls, the face furthest out wins; an edge both along a wall and through a free wall end (F2b) takes the farther of the two.
3. **W2 What joins it moves with it.** The edges between two real corners (45° or sharper, where moved edges meet in a mitre; a corner drawn at 45° is one wherever it lies, rounding aside) form a run, and every edge of a run moves out as far as the one that moves farthest: a curve beside a moved edge moves out parallel (its radius changes by that much), and so does the straight edge beyond it, up to the next real corner. A curve over a curved wall below reaches that wall's face (F2, now whole). An outline with no real corner (a stadium) moves out evenly all round. A round floor that only touches a wall at one point runs along none.
4. **W3 Points and hollows.** Where the outline comes to a point (a corner sharper than 135°) and the two moved edges' lines meet more than 8 times the larger move away, or never, the point squares off between the two moved edges instead of leaving them slanting to it. A hollow curve tighter than the move, which would fold over itself, is untied: the outline keeps its largest piece, unless untying it would close a hole (a slot drawn into the floor whose sides moved into each other), when it stays as moved and the pocket stays open. Only a floor reaching over the walls below squares off its points: room slabs, voids and ground pits keep their points as before.
5. **W4 Floors beside.** What a floor's moved edges would cover of another floor flat on its level, drawn as shown (a repeat's copies included, anything hidden in any way left out), stays that floor's: the growth is cut by those floors' outlines as drawn on their own points (before they reach over the walls below). A floor is beside when its box, grown by its largest bend, comes within a metre of the moved floor's box. The floor's own outline is never cut. The meshes and every reader of `drawnOutline` agree.
6. **W5 Walls rising through.** Where a floor's edge runs inside a wall rising through its level (a tall wall of the level below), it stops 1 mm inside that wall's outer face, however far the rest of its run moves: no lip of floor on the tall wall's face. The face is measured from the wall at both ends of the piece (an edge a centimetre or a degree off the wall's line is still inside it). Such an edge is cut where the wall starts and stops, and steps there by as much as the run reaches past the tall wall's face; one end of the step lies in the wall (S1 does not count it), and where the tall wall's face lies inside the walls below, the walls step there too.

The floor's own level is unchanged in phase 1 (v42 F2b and v11 rule 2 hold there): every measured step was upstairs, and the own-level half of Q3 has a case still to decide (two floors either side of one wall would both reach its far face and overlap in a doorway).

Right when (phase 1): no step on the user's houses and the reference houses; only floors that had steps change, and none of them loses area or moves onto another floor at its height; the fit check otherwise at its baseline, with the near misses where a floor's curve leaves a wall below named (its edge crosses the wall's face for a few centimetres there: Q3's overhang); typecheck, lint, tests and build pass.

### Phase 2: railings meet (v43 round 2 Q5)

Measured first on the user's houses (details on this PC): every solid run, hand-drawn ones included, already sits on a wall below (its faces) or flush with the drawn edge it stands by, phase 1's moved edges included; none stands centred. What was wrong: a body's end poking out past the far face of a wall its end runs into slantwise, and a short run a degree off a wall below's line standing 8 cm off it.

1. **R8 Ends run into the wall.** A solid railing's end that meets a wall of its own level (as v42 R4 reads it) and is too slantwise to stop on the wall's near face stops 1 mm short of its far face instead (not in the face's plane): walking each side of the body in from the end, the corners past that line move onto the side's crossing with it, for every run they belong to, so runs stay joined. At a corner of two walls, it stops so for each. The far face is measured on the piece of the wall beside each point (a curved wall's face is the curve); past the wall's own ends nothing is past it, so a body running out beyond a wall's free end stays whole, but a side that crosses the face beside the wall on its way there stops where it crosses, and the end's own edge stays off the face too (both sides cut on one line where it would not). Where a curved wall's pieces meet, the face is shared on their bisector; at a corner of two walls the end meets both (within a wall's half thickness and 2 cm of each), and the corner's outside is shared between them on the bisector of their two faces. A side that goes past the face and back into the wall (a run inside the wall a few degrees off its line) is not cut. The side it comes from is where its first point clear of the wall lies: outside it (between its faces beside one of its pieces, or past one of its own two ends by up to half its thickness, is in it) and in no other wall of its level unless beside this one off its faces; a railing wholly inside the walls, or coming in along a wall's line from past its end (within 3°), is left as it is; one coming from past its end slantwise stops at the face away from its end when its end lies outside the wall's faces (the end is beside the wall on its own side), else at the face it heads for. A stop that would leave a corner it moved more than three thicknesses from its run, or turn a run inside out, is not made. One ending on the near face (v42 R4) and one running beside a wall are unchanged. Closed railings have no end.
2. **R9 Over a wall below, measured across.** A run over a wall below (v42 R2) takes that wall's faces measured from the point of the wall's line straight across from the run's middle, not from the wall's start: a 5 cm run 1.5° off a 5 m wall's line stood 8 cm off it.
3. **R10 Inside a wall, inside it.** A run along a wall of its own level (within 3° of the piece of the wall beside each of its points), its middle inside that wall's body and each of its points inside it or past one of the wall's own ends between its faces' lines, keeps each side 1 mm inside the wall's faces, measured across from each point inside: the wall hides it, with no face in the wall's plane and none standing out of it, and past the wall's end its sides go on in the wall's faces. A point within a centimetre of a wall's end counts as inside. A body R2 placed out of the wall by a drawn edge (its middle outside the wall's faces) stays where it is, never folded. A run slantwise into a wall is an end's (R8). Where a side R10 moved joins one it did not on the turn's bisector (item 4, a fold), the moved side keeps its line and the other meets it at its square point.
4. **Joins of unequal sides.** Where two runs' sides stand at different depths and barely turn (under 10°, the runs pointing the same way: a half-turn back is no bend), their mitre lands far down the runs; when it lies more than half of either run into it (or past v42's mitre limit), the two sides join on the turn's bisector at the mean of their depths. A real turn keeps its mitre, flush with the faces it was placed on. Turns under 1° still end square (v42).
5. Bars and glass are unchanged (they stop at the face, v42).

Right when (phase 2): no solid railing body past the far face of a wall its end meets, or out of a wall it runs inside, on the user's houses; no jog in a solid railing's body along a straight line, and no corner far from its run; the fit check at its phase 1 results; typecheck, lint, tests and build pass. The user's photos 2 and 3 are matched with pictures in the proof step.


### Phase 3: no line, no flicker (v43 round 2 Q1, Q2, Q6, Q8, Q9)

Measured first on the user's houses (details on this PC; no edge-line or occlusion pass draws lines: the outlines are selection only). Each line where parts meet is made of one or more of: a plane offset (a slab edge SLAB_PROUD out from the wall below; a terrace roof's 4 mm), coincident faces (flicker), and a pattern break, because every kind of part lays its texture its own way: a wall along itself from its own start and up from its own floor, a slab edge by its position in the house but on each chord's own line (so a curve breaks at every chord), a solid railing from 0 again on every run and up from its foot (so a curve of 5 cm runs restarts every 5 cm), a roof edge round its own outline from its first point and down its own depth. Two walls on one line break where they meet; so does a roof edge on the wall under it, flush as it is. A textured finish draws the texture's own surface whatever its kind (the kind's roughness and metalness only show without a texture), so on the user's houses wall, slab edge, railing and roof end are one paint.

1. **What counts.** Between parts of the same paint, any of the three is a line, a pattern break included. The same paint is the same colour and texture (id, scale, turn) and, without a texture, the same kind's surface, as the look draws them (one function decides it). Measured on the user's houses: New, on WebGPU and WebGL alike, draws a texture with its own surface whatever the kind (wall, slab edge and railing one paint); Classic draws the texture's mean colour on the kind's surface (a metal railing on a plaster wall: two paints, one clean line). Between different paints, one line, with no offset and no flicker.
2. **J1 The seam finding** (`src/dev/fitSeams.ts`, part of the fit check; the scene read by `sceneFaces`, a part's faces by paint, the texture place in tiles through the catalog's turn and scale and the map's own uv matrix, a texture's stand-ins unpatterned, and counted so that nothing read is never taken for nothing found). It reads the upright faces drawn (walls, floor and slab edges, solid railing bodies, roof edges and ends), hidden parts and faces inside a wall body (W5, R8, R10's insets) left out, and (v43) a face other parts' faces cover back to back, lying within 0.5 mm of it all over where they overlap, leaving no piece of it wider than 0.5 mm uncovered (twice the piece's area over its outline's length; two bodies touching there, one each side, as two rooms' slabs meeting or a corner's two mitred ends; a piece two parts cover counts once; a see-through face, glass, covers nothing), and the tops of floors, rooms' floors and roofs, where floors meet floors (undersides and walls' tops lie under what hides them; tops that overlap are the shared planes, item 5; a finish patch's centimetre is a step by design, so tops are read up to 7.5 mm apart). Planes are measured apart where the faces overlap. It reports: *proud*, two parts' faces facing the same way (within 5°, a curve's chords included) meeting along an edge or overlapping with their planes 0.5 mm to 1 cm apart there (2 mm is a line), v43 rule (f) except between a curved part (one with upright faces turned from each other by under 10°) and another: up to the sags of the two faces' chords (angle to the nearest-turned face × the narrower width ÷ 8, each counted only under 1 mm: a wall's or floor's curve is cut at most 10 cm and 3° a piece; two wide faces a degree apart, or a railing's own steps, are no curve's chords), two cuts of one curve; and where the other face bends under a quarter as much as the curve (a straight one) and the two touch (an edge of one lying on the other under 0.5 mm, or a corner of one in the other's plane) within √(2 · gap · 5 m) of it in plan, their faces turned from each other by at least half of gap ÷ that distance: the curve leaving the other face where they touch (a curved wall below leaving a straight floor edge, the overhang W1 intends), not a step. Two parallel faces are a step however close a touch, and so are two straight parts turned a little (a railing a degree off a wall) and two curves bending alike (a jog in an edge on the curve below); *flicker*, such faces under 0.5 mm apart overlapping by more than 1 mm each way; *pattern*, two faces of the same paint (one part's or two) meeting along an edge, side by side through a join under a real corner (W2's 45°, a curve's chords and a straight face tangent to a curve included) or one above the other, whose texture places at the shared edge differ by more than 1 mm, compared modulo the texture's tile.
3. **J2 One texture rule for upright faces.** v is metres up from the house's ground (y = 0). u is metres along the face, to your right as you face it, run on through every join under a real corner (a turn of 45° or more). The faces of each level's walls form runs (faces joined end to start without a real corner, round curves and through junctions of two walls), and u is the distance along the run (`finishes/runs.ts`, `levelRuns.ts`). A run laid from nothing before it has its longest face at its place (u there is the distance along the world's own axis it runs along), and a closed one (walls round a room with no real corner) starts again at its longest face's start. The walls of a level above are laid from the level below's, and each level's floor and slab edges from both levels' walls: a face lying in a face of those runs (a corner or its middle within 3 mm of its plane, facing its way within 10°, reaching into it along it, or past an open end of it by up to a metre: an overhang) takes that run's u there; the faces between carry it on; where a run comes back into one out of step (the two ways there differ in length) it starts again at that joint. Every part's upright faces, piece by flat piece, take one line of u (so one metre along is one metre of u, as one metre up is of v): from the first run the piece lies in, its level's walls', the level below's, then its level's edges', and carried on along the part's own runs between; a piece in none keeps its own part's run. Every kind of part draws its texture at the same scale. A pattern then breaks only at a real corner, at a closed run's one place, where a run comes back into another out of step, and where paints differ. Existing textured houses show their patterns shifted (drawing only; nothing stored changes). Known limits (END-LIST): a flat piece takes one line, so one lying across where its run starts again shows the break along its far side; one lying in two runs' faces that disagree follows the first; roof slopes are not upright faces and keep their own.
4. **J3 Flush.** Measured: the 2 mm a slab stood out past the wall's face kept it out of two faces it would otherwise lie in, the face of the wall standing on it (that wall's rest, drawn down through the slab's thickness so it never floats, and the hair the slab's top stands over the level's floor) and, round a hole along a wall, the wall's inner face. So:
   - (a) A room's slab reaches the outer face of the walls round it exactly, a drawn floor the face of each wall it runs along, a hole's edge the face of the wall below it (v42: SLAB_PROUD, 2 mm, past each). A slab edge inside a wall rising through the level still stops SLAB_PROUD inside that wall's inner face, hidden in it. A slab cut keeps the corners it was given where they were, off the clipper's 1 mm grid.
   - (b) An upper wall's rest gives way to what fills its strip: the level's slabs (glass ones excepted: glass joins only glass), its flat drawn floors, the walls of the levels below drawn through the slabs' thickness (walls rising through the level, and on a split level the lower walls still standing at its height), and a terrace of the level below that fills the strip's whole height (as thick as the slab or thicker, at the slab's height). Where they cover only part of the rest, what is left is drawn (chalk, carved by cut shapes as the whole rest is).
   - (c) A slab's sides are not drawn where a face lies along them (within a millimetre): above the level's floor the face of a wall or a solid railing standing on the floor, or of a wall of a level below rising past it (a slab corner at the outer faces of the upper walls running past the end of a tall wall beside them), below it the face of a wall of a level below drawn through the slab. A glass slab keeps its sides. A platform's sides likewise give way to the walls and solid railings standing on its level's floor (the ground's too), where they are solid up to the platform's top: a lower window sill, wall or railing keeps it.
   - (d) A drawn floor over no room stands at AUTO_FLOOR_Y, as the slab beside it (v42 set it SLAB_PROUD lower so the two tops never shared a plane): F3 already cuts it where it lies over the level's slabs, so the two meet edge to edge, which the shared planes (item 5) check. Rooms side by side all stand at AUTO_FLOOR_Y too: a room's floor is lifted NEST_STEP (0.5 mm) for each larger room it lies inside, so an inner room's floor still wins (v42 lifted every room but a level's largest by its rank in size, which left a 0.5 mm step where a drawn floor met one). A platform stands at its height exactly: v14 lifted each 0.5 mm for every platform of its level and height before it so the later won where they overlapped, but F4 cuts the earlier there, so the lift only made a step where the later one ended or where two met.
   - (e) A terrace (a flat roof under a level above) lies on the wall face like the slab beside it (HUNG_ROOF_PROUD 0, was 4 mm), and the level above cuts it wherever it shares the slab's height at all (F5 read only its underside).
   - (f) A glass room's slab stands SLAB_PROUD past its walls' faces, as every slab did in v42: its walls keep their rest inside it (glass joins only glass), and the rest's face never lies in the glass's side. One rule (slab.ts `glassRoom`, `slabOutline`'s `glass`) for the slab drawn, the fit check's outlines, slabCovers and the walker; beside another room the glass's 2 mm into it is cut away with the rest of the strip it stands over (v42 F3).
   - Where coplanar faces of two parts overlap, one is cut, not lifted. Known limits: while a wall bend or a railing is dragged, the slab's side gives way at the committed position; cutaway and Plan sections are not part of the fit check; a terrace thicker than the slab, beside an upper wall's face, is not given way to (none on the houses); parts meeting along or at a curve each take their own chords (a railing's are v39 railSteps), so where their chords cross, or where a curve leaves a straight face at its tangent, two faces lie up to half a millimetre apart for a few centimetres (found as flicker; rule (f) reads the offsets between, under 1° turned, as the curve leaving); a pitched roof's low edge under a wall of the level above reaches half a plain wall into it (P2) through that level's slab, its piece there a wedge inside the slab's thickness, so its gable shares the slab's side plane for the wall's thickness (found as flicker; F5 cuts only flat roofs). A flat roof set lower than the wall tops (Above walls under 0) with no overhang has its edge in the plane of the walls' outer faces over the drop: it flickers there (on main for any flat roof; a terrace, 4 mm proud before v43, now too; none on the houses; END-LIST).
5. **J4 The shared planes.** The fit check's shared planes go to none on the user's houses.
6. **J5 Dragging.** Every drag draws a ghost and lands one change on release (measured: wall points, bends, openings, shapes, groups, arrows), so a drag holds the frame rate whatever fusing costs. Landing a change on the user's largest curved house is timed on this PC against main (DECISIONS "v43 landing a change"; the numbers stay with the user's houses); phase 3 may not make it slower than main. If it would, the parts being dragged draw unfused until let go.

Not in phase 3: smooth blends; a kind's surface under a texture (as v40 drew it).

Right when (phase 3): the seam finding test-first, its baseline taken on the user's houses and the 14 reference houses before the change; after it, no proud, flicker or pattern seam between parts of the same paint on any of them, and no flicker anywhere; the fit check otherwise at phase 2's results; J5's cost; typecheck, lint, tests and build pass; pictures before and after in New, Classic and WebGL in the proof step.

## v44: free windows (the user's answers, 2026-12-20; DECISIONS "v44 round 1", "v44 round 2")

Building, each phase test-first with a reviewer: openings stand on wall, not on one wall part or one storey. A window or bare hole runs on across joints where the wall carries on straight or curves on smoothly; one wall takes any number of openings one above another; a window or bare hole may run through the floor line onto the wall above, the floor's edge behind the glass; corners join on their own at both ends of a window (the Corner button goes), curved walls included, from 60° to just under straight; the tool takes any drawn, unlocked wall on any shown level. Stored openings keep `wallId` and `offset` (no new field, save v26 unchanged). Not building: doors that stack or run through the floor; a window folding its glass at a bent joint; a wall standing against glass; corners where a third wall also ends, or sharper than 60°; windows with no wall behind them; arches and round openings across a joint or floor line; the smooth blend (END-LIST 21).

Right when: on a test house, a window across a joint; two windows stacked on a tall wall; one window through both storeys, on a tall wall and on two stacked walls; a window across a round room's joint and from a curve into a straight; a square room and a 12-sided room each wrapped in windows joined at every corner, without the button; a moved wall carrying its windows; a deleted wall leaving a red window with its reason; before and after pictures of each in New, Classic and WebGL. The user's 9 houses and the reference houses load with every point unchanged, every wall cut as before except where a window runs corner to corner (now joined at both ends; named in the proof); the fit check at no more rows than main; dragging a window on the user's largest house holds at least 20 FPS; typecheck, lint, tests and build pass.

### Words

- An opening's **span** is its width along the wall line, centred `offset` metres from its wall's a end; its **heights** run from its sill (from its wall's bottom, as before) to its head. Both may now reach past its own wall.
- Two walls **carry on** at a point when they are on the same level, they are the only walls with an end within 1 mm of it, their directions there agree within `CARRY_ON_TURN` (1°: a curve meeting a curve or a straight smoothly carries on), their bodies are the same (thickness and line offset, read facing the same way) and their bottoms are the same. A wall of another level ending there counts as a third wall when either rises into the other's level (a tall wall), whatever the heights, as a split of a tall wall was refused before. A **run** is a chain of walls joined where they carry on.
- A wall **above** a wall W, over a stretch of W's line: a wall of the level directly above W's (by base) lying on that line (a straight wall's ends within 1 mm of W's line; a curve on the same circle within 1 mm), with the same body read facing the same way, standing on its level's floor (bottom 0) exactly `SLAB_THICKNESS` (1 mm) above W's top; W reaches its level's height (neither low nor tall, its top the level's height, where the slab sits). Between the two is the **floor band**: no sill or head may end inside it ("It can't end inside the floor"). A tall wall is one wall: a window on it already reaches its top.
- An opening's **carriers** are the pieces of wall under it: on its own storey, the walls of its anchor's run its span overlaps; on each storey above that its heights reach, the walls above covering its span, chained where they carry on. Each carrier has the stretch along that wall and the heights on it (from that wall's bottom).
- Its **anchor** (stored `wallId` and `offset`) is the carrier under its centre on its lowest storey; on a joint, the earlier wall of the run. When no carrier is under its centre (rule 7 kept it after a wall went), the carrier nearest its centre along its line, the offset measured on that wall's line carried on past its end.

### Phase 1: where an opening stands (pure, read by every edit and drawing)

1. **F1 Carriers** (`standingOf(doc, opening)` in `openings/runs.ts`): walking the anchor's run out from the anchor both ways until the span is covered, then up storey by storey while the head is above the storey's walls' top. A span end left past a run's end, or heights left above walls that have nothing above them, is a problem (rule 3), not a carrier. Memoized per document, read again whenever a wall, opening, level or roof was added, removed or replaced; the store gives each commit fresh records, so nothing read from a draft mid-edit is read for the new house.
2. **F2 Holes** (`holesOn(doc)`, per wall): every wall cuts the part of every opening on it, as a copy of the opening in that wall's frame: `wallId` that wall, `offset` and `width` along it (a span reaching past its ends where the run carries on keeps its full width, running past them; on a wall facing the other way, mirrored, its depth side swapped), `sill` from that wall's bottom (below 0 on a wall above), `height` unchanged (above the top on a wall below). Every reader that cut a wall's openings reads these instead: wall meshes and prisms, floors beside walls, the walker, facades and patterns, stair clearance, corner ends. An opening on one wall is its own only hole, unchanged.
3. **F3 Where it may stand** (`specProblem`, the one rule for placing, dragging, sizing and card edits), in order:
   - a. The size rules as today (`sizeProblem`), with the top limit of rule 3d.
   - b. Only a rectangle crosses a joint or a floor line: "Only a rectangle can cross a joint". A door never continues onto a wall above (its top limit is its own wall's top).
   - c. Along: each end of the span lies on its run, `OPENING_END_MARGIN` inside the run's ends, except that rect glass or a bare hole may end exactly (1 mm) at a corner end (v16 rule 11). Past an end where the next wall would carry on but for its body: "The wall parts differ in thickness"; where a third wall ends at the joint: "A wall meets it there"; otherwise "Too close to the wall end".
   - d. Up: the top limit is the lowest top (`openingTopOver`, per carrier, as today) over its span on the highest storey it reaches; it reaches the storey above only when its head is above its storey's top and every wall under its span there has a wall above, all of them with nothing between (no third wall, carry-on joints).
   - e. No two openings share any of a wall: on a wall both cut, their stretches overlap along it (more than 1e-9) and their heights overlap (touching is fine): "Overlaps another opening".
   A window above a door on one wall is two openings one above another (Q4 keeps doors from stacking onto anything, not windows from standing over a door).
4. **F4 Standing** (`standingProblem(doc, opening)`): a placed opening that a later change left where it may not stand is kept, drawn red whether selected or not, and its card says why. Only what leaves it without wall counts: its span past a run's end (no margin: 1 mm), a joint bent, a body changed or a third wall at a joint under it ("No wall under part of it" or the rule 3c texts), heights left above walls with nothing over them or ending in a floor band, and today's too tall ("Too tall here: lower it to x m"). Not `OPENING_END_MARGIN` nor overlaps between placed openings: measured on main, one reference door stands 5 cm from its wall's end and must not go red.
5. **F5 Anchor again** (`anchored(doc, opening)`, run by `edited` after every wall edit and by `keepOpenings` after a delete): an opening whose centre has gone past its own wall is anchored on the wall of its run under its centre (on a joint, the earlier): its `wallId` and `offset` rewritten, and on a wall running the other way its `flip` and depth side, so nothing moves in the world. An opening whose centre is on its own wall (every one in an old save) is left as it is.
6. **F6 Corners.** A **corner end** is a wall end where exactly two walls meet at an inside angle from `CORNER_ANGLE_MIN` (60°) to under 180° less `CARRY_ON_TURN`, read from their directions at the end (curved walls included). Two openings pair at a corner end when each one's span ends there (1 mm) on its own wall of the pair, both glass or both bare, both rect, with the same sill and head as world heights (1 mm) and the same depth side (v16 rule 9). An opening may pair at both of its ends (v16 read only one: the bug the user hit). Pairs chain round a room: an edit to the sill or height of one applies to every opening of its chain, in one undo step.
7. **F7 Wall changes.**
   - Deleting a wall (or a level): an opening goes only when no wall it stood on is left; otherwise it stays, anchored on what is left (rule 5), and rule 4 shows it red.
   - A split inside an opening is allowed when the opening still stands after it; refused as today otherwise (a wall drawn into it ends on the glass).
   - Heals, junction moves, bends and wall drags keep each opening's place on its anchor as today; rule 4 shows any that no longer stand (decision Q5), except that a wall left ending on its glass is refused (Q6), and a junction move refuses, as today, an opening that stood on its wall alone and would no longer fit it (`edited(…, 'keep')`).
   - A wall's base may not change so that an opening that stood stops standing; nor may a level's height carry an opening that stood on its own storey up into the next (refused with today's "lower it first").
   - A wall's height, or a level's height, may not change so that an opening that stood stops standing (today's "lower it first").
   - Copy, cut and paste, a group's move, turn and mirror, and repeats keep an opening with its anchor wall, as today; one whose other carriers are left behind stands red in the copy (rule 4). Every place that deleted openings by `wallId` (deleting a wall, a level, a junction's swallowed wall, the hanging trial's screen) follows the first point.
   - The walker treats only an opening's own storey as a doorway: a through-floor window's part on the wall above (its sill below that wall's floor) is glass there, never a door.

### Phase 2: drawing

8. **D1 Cutting a wall** (`wallBoxes`): holes may share a stretch of a wall (one above another). The wall is cut stretch by stretch between every two neighbouring hole edges along it and stands over each stretch in the heights no hole covers, each piece's reveals and bends as before. A wall whose holes never share a stretch is cut into exactly the boxes it was before, in the same order.
9. **D2 Along its run** (`openingLine`, `runLine`). An opening's frame, glass, ledge, bars and leaves are laid along its own storey's run: on a run that is one straight line (every wall straight, all the same direction) exactly as on one straight wall, in the anchor's frame; on any other run swept along the run's line at each wall's own stations so the walls meet the frame (glass swept so is bent, and not traced: v35 rule 2). On one wall, exactly as before. The ghost and resize preview follow in Phase 3.
10. **D3 Corners.** A pair meets on its mitre whether its walls are straight or curved; a curved half is cut by the mitre plane at its end. Each cut is given in the frame the opening is drawn in (`senseAt`: its run's sense at the member's end, along that end's own tangent), whichever wall of its run the member is on. Each wall end of a pair has its corner block left out over the heights of the hole part reaching it.
11. **D4 Through a floor** (`throughPieces`). Along the stretch of a wall where an opening runs through its level's top onto the wall above, the stretch is read by the level above as a wall rising through it: a room's slab stops 2 mm inside that wall's inner face, as along a tall wall (v43 W5); a floor drawn on the level stops there too (not W5's 1 mm inside the outer face: the glass is inside the wall's body); the wall standing over it leaves out its rest there. The floor's edge stands behind the glass, but for the stretches with a floor on both sides (SPEC v56 rule 6). The fit check's step finding exempts these jogs as it does W5's. The walls below and above each cut their part (rule 2).

### Phase 3: editing

12. **E1 Which walls** (`takesOpenings`, `useWallPointer(…, { anyLevel: true })`). The opening tool takes any drawn wall on any shown level, its height read from that wall's own level floor; hidden walls, locked walls (on the active level too: before v44 a locked wall took the tool) and the part a cutaway took off do not take it. An opening on another level answers the opening tool as the active level's do. The Shape tool, which shares the wall pointer, keeps to the active level.
13. **E2 Along the run** (`runOf`, `alongRunAt`). The ghost, a drag and a resize read the pointer along the opening's whole run (its wall's run to both ends; its wall alone for a shape, rule 3b), on the move grid from its wall's a end: a drag moves the centre across joints (`movedTo`: the ghost draws and the release commits the same opening, anchored again, rule 5), a resize moves a side past its wall's end onto the next wall of the run (`sizedAlong`, committed anchored by `resizedOpening`), and the head arrow goes up onto the wall above as far as rule 3d allows (`reachOf`). The ghost and the handles are drawn along the same line the opening is (rule 9). v16's snap of a side onto its wall's end within 5 cm is gone: only a corner end can take a side, by rule 14. Along a run that turns (a curve anywhere in it) a side handle reads the pointer where it meets the walls' faces themselves, about the opening's height (`alongRunOnSurface`); over a straight face seen nearly edge-on it reads the plane through the handle as on a straight run; where it meets no wall (above the walls, past an end) it takes the run's point nearest the pointer on screen among those the camera sees (`alongRunNearRay`), so the side holds or goes to the end, never back. The head and sill arrows, like the side handles, are on a selected opening on any shown level, not only the active one (rule E1); on a level above the active one, not drawn, there are none.
14. **E3 Corner snap** (`cornerSnapped`). Placing, dragging or resizing rect glass or a bare hole, a span end within `CORNER_SNAP` (0.2 m) of a corner end of its run snaps onto it, the other end staying put when sizing (the centre moving when placing or dragging, onto the nearer corner when both are in reach). Where another opening of the same fill already ends there on the corner's other wall, the new or changed one takes its sill, height and depth side, so they join (of stacked ones there, the one nearest its middle height); an edit that would then not stand is refused as any other.
15. **E4** The Corner button and its card row are gone (`cornerWindow.ts`, `makeCornerWindow`); corner windows are made only by ends meeting at a corner.

### Phase 4: the proof

16. **P1 The test house** (`v44House`, `reference/v44.json`, last of the reference houses so the older ids stay): a square room and a 12-sided room wrapped in windows joined at every corner (16 pairs); a 5 m window across two straight joints; a 2 m window across the smooth joint of a half circle in two quarters; three windows one above another, and a window over a door, on one wall; a window from 1 m up on the ground floor through the floor to 1.2 m up the wall above; a door across a straight joint; a window past a wall's free end, red. `v44House.test.ts` holds each case.
17. **P2 Drawn through a floor** (`openingCut`, `useOpeningCut`). A window running up through a floor shows as far as the walls under it are drawn whole, storey by storey: whole while every wall it runs on is drawn whole, though its top is past its own wall's top. Where a storey's walls are cut (a cutaway, Plan) it stops there, so it hides as any opening taller than its wall's cut does; its hole stays cut. Where the next storey is not drawn (a level above the active one: its own level being edited), it stays shown and editable: its glass is drawn cut off at the drawn walls' top (`clip`), its handles and arrows where it really ends. One past its wall's top with nothing above to run onto was hidden until v57; now it shows, red (rule 4), as does any opening too tall for a wall that is drawn whole.
18. **P3 The fit check reads through windows.** A wall's top is gone where a window runs up out of it (`FitWall.open`, from the carriers of the storey below each upper storey): no part rests there, so no ledge is read along that stretch or a wall thickness either side of it.

## v45: street and neighbour houses (the user's answers, 2026-12-20; DECISIONS "v45 round 1" to "v45 round 3")

Building, in phases with tests and a reviewer: a procedural house module (five styles), neighbours only on lots along streets facing their street, a sunk carriageway behind a plain concrete kerb, a broom-finished concrete sidewalk, street trees and light poles, the Site card's Street style and a Clay switch.

Right when: the intent record's checks (DECISIONS "v45 round 3").

Since v53 the neighbours are other houses. What it replaced here: phase B whole, the lots' widths in A3, A4 to A8, what a lot holds in A10, C7, the boundaries and the lights' colour in C8, the houses' massing in C10, D1, D2 and phase E. A light now moves along by up to 5 m (A9; v53 rules 34 and 42 say from what), and the Japanese street has none of its own (v53 rule 26). The roads, the rows, the ground and its surfaces are still these.

Settled in round 4: the grass strip goes (the reserve is 10 m) and every house keeps a driveway. Settled in round 5 (DECISIONS): the kerb radius stays 4 m (Q14 said 6 m; a 6 m kerb leaves 0.2 m of sidewalk at our lot's corner, 4 m leaves 1.0 m), and the kerb is plain concrete, unpainted.

### Phase B: the house module (`src/features/street/houses/`)

1. **H1 Frame and contract** (`generateHouse(spec, room)`). A house is built in its own frame: plan x across its frontage, z from back (-) to front (+), y up from the ground (0). `room` is the rectangle the lot leaves it (`w` across, `d` deep); the house picks its own size inside it (rule H4) and returns its parts, its **bounds** (the plan box and height of everything it drew, read from the parts, so overhangs, carports, screens, chimneys and planters count) its footprint centre and its **drive** (the stretch across its frontage a driveway meets: the carport when it has one, else 3 m at one end of its footprint by its seed, and how far forward the frontmost part of any kind stands over that stretch). Every part lies inside `[-room.w/2, room.w/2] x [-room.d/2, room.d/2]`, and its bounds are what the street keeps clear of the roads, our lot and the other houses. A room under 5 x 5 m gets no house (null).
2. **H2 Parts.** A part is a box (two corners), a flat polygon or a slab (a polygon given a thickness straight up), each with a **paint** (one of the palette's names) and a **kind**: `massing` (the volumes and roofs), `detail` (frames, mullions, slats, doors, screens, chimneys, carport posts, planters) or `glass`. A box given with a corner past the other on any axis (more than 1e-9) is a bug and throws; it is never turned round.
3. **H3 Styles** (`HOUSE_STYLES`), each with its roof families and massing variants, ported from the preview (`house-builder/proto-houses/widget.html`):
   - **Modern:** roof flat; variants stack (an upper box slid over a ground floor), L (a two-storey wing and a single-storey one), loggia (an upper floor over a recessed ground floor). White or grey render, timber or dark upper box, big glazing.
   - **Mid-century:** roofs gable (low, 8-14 degrees), butterfly or flat, deep overhangs; variants plain and carport (a carport only with room for it); breeze-block screen and stone chimney by chance; one accent colour on the door.
   - **Nordic barn:** roof gable (38-48 degrees, gable end to the street, a glazed gable); variants one, two (a smaller barn beside) and link (a flat-roofed link and annex). Black, falu red, white or grey wood.
   - **Tropical modern:** roofs hip and flat (slab); variants twotier (an upper floor set in over a wide ground-floor slab) and full (two full storeys); timber slat screens.
   - **Japanese minimal:** roofs shed, flat and gable; variants one and two (two volumes side by side); a slatted screen beside the door.
4. **H4 Size.** Each style has a size range (`w`, `d`) and a least size. The house draws its size from its range by its seed, held to the room. A room under the style's least size gets the style's **compact** house instead: one storey, one volume filling a footprint of the room held to 10 x 10 m (`COMPACT_MAX`), less its margins, the style's palette, its roof (gable, shed, hip or flat as asked) and a door and a window; it still fits rule H1.
5. **H5 Spec** (`HouseSpec = { style, roof, variant, seed }`). The caller picks the roof family and variant (phase A keeps neighbours from repeating them); a roof or variant the style does not have is a bug and throws. Same spec and room, same house, part for part.
6. **H6 Geometry** (`houseGeometry(placed)`): every placed house (spec, room, plan centre, facing 0, 90, 180 or 270 degrees: 0 keeps its front to +z, 90 turns it to +x, 180 to -z, 270 to -x) merged into three geometries, each with a colour attribute (linear, from the palette): **massing**, **detail** and **glass**. One draw call each for the whole street. The New look and Classic draw the colours; Clay draws every massing and detail part in one clay colour and glass in a darker clay.
7. **H7 Bounced light.** Only the massing mesh is traced; detail and glass carry `UNTRACED`. Glass is opaque, never transparent, so the traced glass never takes it.
8. **H8 Budget.** A house is at most 4000 triangles in all, its massing at most 400; a test reports the largest per style over many seeds and rooms.

### Phase B proof

9. **P1 Tests:** for every style, variant and roof, over rooms drawn from today's `placeHouse` across seeds and the 5 x 5 floor: inside the room, bounds equal to the parts' extent, no throw, the budget, same spec same parts, and each facing keeping the bounds inside the turned room.
10. **P2 In the app** (dev only, `?houses=new`): today's neighbours drawn by the module, each on its footprint as its room, facing its road (the top row faces +z, the bottom -z, the left +x, the right -x), style, roof and variant drawn from its index and the street's seed. Pictures in the New look go to the user for the taste verdict, and the edit rebuild time with Bounced light on is read at `?ref=v23-street` before and after.

Measured (2026-12-20, `?ref=v23-street&look=new&ddgi=1`, four wall edits): the edit rebuild took 2.1-2.6 ms with today's boxes and 2.4-3.6 ms with the module's houses (51 traced meshes either way: detail and glass are untraced). The largest house per style over the test rooms: 420-960 triangles, its massing 72-144.

### Phase A: the street model (`src/features/site/street.ts`, pure)

11. **A1 Cross-section.** A road's reserve is 10 m (`ROAD_WIDTH`): from its centre line, a 3 m lane, a 0.15 m kerb (`KERB_WIDTH`) and a 1.85 m sidewalk (`SIDEWALK_WIDTH`) each way. Its near edge stays on our lot's edge; it runs the extent's length, as v23's.
12. **A2 Rows.** Each street has a **far row** (across the road, its front on the reserve's far edge) and a **near row** (on our side, beyond each end of our lot, its front on our lot's edge line). A far row is as deep as our lot's side across it (`lot.d` for top and bottom, `lot.w` for left and right) held to 20..30 m, cut at the extent; a near row is as deep as our lot's side along it held to 20..30 m, but on a corner the left or right street's near row (laid after the top or bottom one) is never deeper than our lot (so the two near rows do not meet behind it); on a through lot half our lot when each half keeps 16 m, else all of it (the first street's row takes it and the second street's is cut away, so that street shows the lots' backs). Rows are laid in this order: the far rows of top and bottom, the far rows of left and right, the near rows of top and bottom, the near rows of left and right. A row's run is cut by every crossing road's reserve and by every row laid before it whose rectangle it overlaps (so a corner block across a junction faces the top or bottom street). Ground no row covers stays grass: a side with no street has no row behind our lot.
13. **A3 Lots.** A run is cut into lots 10..18 m wide (its last lot may be 8 to 10 m) by its own random stream (from the street's seed, the row and where the run starts), so turning another street on or off changes only the rows it cuts; a last piece under 8 m stays grass (as v23). Each lot gets a **facing** (its front towards its road: 0 = +z, 90 = +x, 180 = -z, 270 = -x) and its own **sub-seed** from the street's seed, its row and its place in the row, so a lot keeps its house when another row changes.
14. **A4 Room.** A lot's house room is the lot less a front setback (3..6 m by the sub-seed, less on a shallow lot so the room keeps 5 m, never under 3 m), 1 m each side and 1.5 m at the back; under 5 m either way, no house (the lot is garden).
15. **A5 Styles.** The street's style (`context.style`, absent = Mixed; phase D sets it) picks each house's spec in row order:
   - Mixed: the style is drawn among the styles whose least size fits the room and that have a roof family other than the house before it in the row (among all styles with such a family when none fits, so a compact house stands there); the roof is drawn among that style's families other than the one before; the variant at random.
   - One style: the roof is drawn among its families other than the one before when it has another, else the same; the variant is drawn among those other than the one before when the roof repeats.
   - "Before it" is the lot next to it towards its run's start (runs go from -x to +x and from -z to +z); the first lot of a run has none.
16. **A6 Driveway.** Every lot with a house gets a 3 m driveway from its front (the sidewalk's back edge) to the house's front: centred in front of the carport when the house has one (a carport is 3.3 to 3.8 m wide, so its clear span keeps the 3 m), else across one end of its footprint (by the sub-seed). It ends at the frontmost part reaching lower than 2.2 m over its width (a wall, a breeze screen or a planter; it runs on under eaves and a carport's roof, between the carport's posts and the house). The module reports it (`House.drive`, rule H1).
17. **A7 Garden trees.** Up to two per lot (0, 1 or 2 by the sub-seed), each a Tree (4 x 4 m canopy) or Small tree (1.5 x 1.5 m), in the front garden or behind the house, its canopy inside the lot and clear of the house's bounds and the driveway by 0.3 m; a spot that does not fit is skipped.
18. **A8 Boundaries.** Each lot with a house has a low boundary by its style on its left side and its back, and on its right side when it is the last lot of its run; the sides run from the setback line (the front of the room the house stands in) to the back, the front stays open. Every boundary lies wholly inside its own lot, and no stretch of one is drawn along our lot's edge (our lot's edge is the user's): a side lying only partly along it keeps the part past our lot's corner, when that is 0.5 m or more. Modern and Tropical: a rendered wall (0.9 m high, 0.2 m thick); Mid-century and Nordic barn: a timber fence (1.1 m, 0.05 m); Japanese minimal: a hedge (1.0 m, 0.5 m).
19. **A9 Lights.** (Poles, trees and boundaries keep wholly inside their lot or the reserve, never on our lot.) Along each road a pole every 25 m, on alternate sides, at the back of the sidewalk: a 6 m pole and an arm with a head over the sidewalk's road edge. A pole whose spot is inside another road's reserve is left out (never moved out of it); one inside a driveway moves along up to 3 m, staying out of other reserves, else is left out.
20. **A10 The model** (`streetContext(lot, context)`): roads, lots (each with its row, facing, sub-seed, room, spec, house, driveway, trees and boundary), lights and the extent. The same inputs give the same street, part for part. v23's boxes (`Neighbour`, `neighbourGeometry`) and the dev preview go.

### Phase C: the street drawn (`streetGeometry.ts`, `streetTextures.ts`, `StreetLayer.tsx`)

21. **C1 Heights.** Our lot, the grass round it, the sidewalks and the kerb tops lie at the ground (y 0); the carriageway lies 0.15 m down (`KERB_HEIGHT`); a driveway lies 5 mm over the grass. The kerb's face stands from the carriageway to the sidewalk.
22. **C2 Blocks.** The extent less the carriageways makes up to four blocks of land. Along each block edge on a carriageway: a 0.15 m kerb, then a 1.85 m sidewalk; the rest of the block is grass, our lot excepted (the Diorama draws it). A block corner at a junction rounds its kerb on `KERB_RADIUS` (4 m), the sidewalk filling between the kerb arc and the square corner its back edges make (the sidewalk keeps a square corner at the lot). Not Q14's 6 m: with a 2 m kerb and sidewalk and that square corner, 6 m leaves 0.2 m of walk at the corner, 4 m leaves 1.0 m; the user kept 4 m (round 5).
23. **C3 Carriageway.** Each road's 6 m strip the extent's length, the junction square drawn once, and at each junction corner the piece between the square's corner and the kerb arc, all at y -0.15.
24. **C4 Soil.** Under it all, the Diorama's soil bands over the extent less our lot, their boundaries at the Diorama's depths, the top band from y -0.15 down; no top faces (the surfaces lie on them). A 0.15 m skirt in the top band's texture closes each block's edge at the extent; the kerb face closes its road edges.
25. **C5 Surfaces (New look).** Carriageway `asphalt_04` (4.04 m a tile); sidewalk `brushed_concrete_04` (2.0 m, its broom lines across the walk; round a junction corner they turn at 45 degrees); kerb `concrete_floor_01` (2.0 m), plain concrete (round 5: no painted bands), top and face, the map running on unbroken round a junction's arc; driveways `concrete_floor_01`. UVs in metres. Each map normalised as v31's (diffuse made a neutral detail map with headroom H, normal map re-centred; no roughness map), the material's colour giving its mean: the colours the user picked from: asphalt `#86827e` (the raw map's mean), sidewalk `#c3c0b8` and driveway `#bdbab1` (the evened maps' means); each diffuse texture carries its mean for bounced light. The kerb and the driveways wear one vertex colour over the concrete map, the driveway's `#bdbab1` (`CONCRETE_COLOUR`), and share one map (only the driveways' material is pulled forward in depth). Served from `public/textures/street/v1/` with a manifest and the licence (3.26 MB measured); fetched only when a street is drawn in the New look; until they arrive, or if they fail, the surfaces are flat. Classic (and Plan and Elevation, which draw Classic): flat colours, the kerb `#d6d2c8`.
26. **C6 Driveways**, from phase A, one flat rectangle each.
27. **C7 Garden trees**: the Tree and Small tree models (`buildPlantGeometry`), at their default heights, all in one mesh.
28. **C8 Boundaries and lights** as boxes: a wall rendered `#ecebe6`, a fence timber `#8b6b52`, a hedge `#4f6b3a`, each its thickness and height along its segment; a light: a 6 m pole 0.12 m square, an arm 1.4 m long at its top over the sidewalk towards the road, and a 0.5 x 0.12 m head at its end, in `#3a3c3f`. Drawn with the houses' detail.
29. **C9 Elevation** leaves out the houses, trees, boundaries and lights (as v23 left its neighbours out); the ground and roads stay.
30. **C10 Bounced light** traces the grass, the soil, the carriageway, the kerb, the sidewalks, the driveways and the houses' massing; the trees, the houses' detail and glass, the boundaries and the lights are not traced. The edit rebuild stays within today's + 5 ms. Measured (2026-12-20, WebGPU, 24 x 24 lot, two streets, ten wall edits after two warm-ups): with these surfaces traced, median 5.4 ms (4.8 to 7.0); the same page with the eight street surfaces untraced, median 6.0 ms (4.3 to 8.3): no cost above the noise. Again once edits stopped rebuilding the street (rule E6's note): traced median 3.8 ms (2.3 to 5.7), untraced 2.7 ms (1.6 to 3.2), so they cost about 1 ms.

### Phase D: the Site card (`SiteOptions.tsx`, `streetEdit.ts`, `core/clay.ts`, save v27)

31. **D1 Street style.** With a street, the Site card shows a "Street style" row: Mixed, then the five styles by their labels; the pressed one is the street's. A press is one "Street style" undo step; Mixed is stored as no style. Saved in the street context (save v27); a file before v27, or a style not known, reads as Mixed, never refused.
32. **D2 Neighbours: Colour or Clay.** With a street, a "Neighbours" row: Colour (the default) or Clay. Clay draws the houses' massing and detail (their boundaries and the light poles included) in one clay colour, `#d9cfc0`; their glass and the garden trees keep theirs. A setting of this browser (`house-builder:clay`), never in the house file, as the photo textures' setting.

### Phase E: the neighbours' shadows on the ground (`groundShadows.ts`, `StreetLayer.tsx`, `core/sun.ts`)

The New sun's shadow box fits our house alone (v21), so the neighbours cast no sun shadow anyone sees. In the New look they get flat ones (round 4: "flat projected ground shadows for neighbours").

33. **E1 Where.** The New look only, with the sun up. Classic keeps today's real shadows (its box, 19 m round the lot, already reaches the nearer neighbours), and so do Plan and Elevation, which draw Classic; Elevation draws no neighbours. In the New look the neighbours' massing and detail cast no real shadow, so none darkens twice; the garden trees still do.
34. **E2 What casts.** Each house's massing parts (volumes, roofs, gable ends). A part's shadow is the convex hull of its corners cast along the sun onto the ground, which is exact as every part is convex. Detail (carport roofs, trims, frames), glass, boundaries, poles and trees cast none (known misses).
35. **E3 The sun.** The very sun the New light uses (`sunToward` in `core/sun.ts`, one function for both), held at 3 degrees up at the lowest; the shapes are cut to the street's extent.
36. **E4 Where it falls.** All the parts' shadows are joined into one shape, so overlaps darken once, and cut off our lot (a neighbour's shadow stops at our lot's edge: a known miss). The part at the lot's level (grass, sidewalks, kerb tops, driveways) is the shape less the carriageways; the carriageways take the same shape moved 0.15 m / tan(elevation) away from the sun, cut to them. Kerb faces take none.
37. **E5 How dark.** A see-through black over the ground. Its opacity takes away the share of light our house's real shadow takes from the lawn at that sun height (measured on screen: about 13% at 17 degrees, 21% at 35 degrees, 20% at 56 degrees), rising with the sun to its full (opacity 0.2) at 30 degrees and fading out with it at dusk; drawn, it takes 12% at 17 degrees, 20% at 35 and 21% at 50 (measured, the same pixels with and without it). Where it meets our house's real shadow outside our lot it darkens twice (a known miss).
38. **E6 The mesh.** One mesh, drawn 1 cm over its surfaces and pulled forward past the driveways, and first of the see-through things (render order -1, so the house's glass, which writes no depth either, always blends over it); it writes no depth, casts and takes no shadow, is never picked and is not traced by Bounced light. It is built again only when the street or the sun changes, never on an edit of the house. (Found on the way: every commit clones the doc, so the street, keyed by the context object, was rebuilt on every edit, against v23 S1; it is now keyed by the context's values, and a test holds every street mesh's geometry across an edit.) Its shapes are joined and cut with every plan point on a grid: a sun lined up with the walls made polygon-clipping throw (the review: one sun in eight along the axes), which would have stopped the scene drawing. On the 0.01 mm grid a sweep of 67,200 real suns still failed twice (a union of many hulls, a winter morning); a failure now tries the same shapes on 0.1 mm, 1 mm, then 1 cm. Should all four throw, that sun draws no shadows. A triangle's facing is judged on the float32 points it is drawn with, and triangles with no area are dropped. One build takes about 6 ms (13 ms at worst over a year of real suns on a 24 x 24 lot, 20 ms on a long through lot), paid on each step of the hour slider.

## v46: Smooth blend, Roundness and the curve tools (the user's answers, 2026-12-20; DECISIONS "v46 round 1" to "v46 round 3", "v46 before the intent record")

Why: the user's grey path floors drawn by hand to meet other floors with no hard edges; asked for with it: how round the corners are, adding points, more freedom curving. Built in five phases, each tested, reviewed and merged on its own (push only with the user's yes): A the curve model and save, B the edit tools, C Roundness on one part, D Smooth blend across floors, E the readers.

Words: a point is **Smooth** (the curves either side of it flow into each other) or **Sharp** (today's point). An edge's **drawn curve** is its stored bulge between two Sharp points, else worked out from its points (rule 5). The **resolved outline** is the stored points plus the joints rule 5 adds, every edge one arc. **Smooth blend** is a part's switch; **Roundness** its value: how round its corners are drawn. A **blend group** is the floors that fuse (rule 21).

### Data and save (phase A)

1. **Types.** `FloorShape` and `RoofShape` gain `smooth?: boolean[]` (one per point, true = Smooth; absent = every point Sharp; written only while one is Smooth), `smoothBlend?: true` (absent = off) and `roundness?: number` (metres, 0..`ROUNDNESS_MAX` = 3; absent = `ROUNDNESS_DEFAULT` = 0.5). Voids get none of them (round 3 Q2).
2. **Save v28.** Versions 1-27 load unchanged: every point Sharp, Smooth blend off. From v28 a `smooth` list that is not one boolean per point is dropped (the points load Sharp); `roundness` is pulled into 0..3; `smoothBlend` other than true is dropped. A pitched roof keeps all three (rule 7). A v28 save round-trips them.
3. **Travels with its points.** Every edit that adds, removes, reorders or copies points keeps `smooth` per point, as `nodes` are kept: adding a point (rule 15), deleting one (its flag goes with it; the field goes when no point is Smooth), a mirror (per point, not per edge: `smooth[j]` follows `nodes[j]`), copy, paste, repeat, saved parts, the room roof's added middle point (Sharp). `smoothBlend` and `roundness` travel with the part.

### Curves through Smooth points (phase A)

4. **Heading.** At a Smooth point the curve heads from the point before towards the point after (round 3 Q4): the unit vector from the previous point to the next; where those coincide (a shape of two points), the point is drawn as a Sharp one.
5. **Each edge's drawn curve.** Edge i runs from point i to point i + 1.
   - Both ends Sharp: its stored bulge, as today.
   - One end Smooth: the one arc through both ends with that end's heading, held to a half circle.
   - Both ends Smooth: two arcs meeting at a joint, each with its end's heading, each held to a half circle. Every joint where two such arcs meet in one heading lies on one circle through both points (the joint circle); the joint is the middle of its arc from one point to the other (built: the equal-tangent biarc first chosen ran off to far joints when the next point lay behind; this one never strays further than that arc's middle). Where one arc already has both headings the joint is its middle and the two arcs are one circle; where both headings are the same and the next point is not ahead, it is the S through the middle of the two points.
   An edge with a Smooth end keeps its stored bulge, unused; it is used again once both ends are Sharp.
6. **One resolver.** `resolveSmooth(nodes, bulges, smooth)` gives the resolved outline (`nodes`, `bulges`, and per drawn edge the stored edge it belongs to, per drawn point the stored point it is or none for a joint). With no Smooth point it returns the same arrays, untouched. Every array kept per stored edge (a roof's overhangs, an edge's supports, straight edges) is spread over the drawn edges through that map (a joint's two arcs take their stored edge's value), and every array per stored point (a flat roof's walled corners) through the point map (a joint takes none). Whatever decides or caches on stored bulges reads Smooth points too: `isCurvedFloor` is true for a floor with a Smooth point; a floor's box is grown by its drawn curves' bounds, not its largest stored bend; every key a floor's drawn outline is cached by (`besideKey`, the mesh hook's key) holds `smooth`, `smoothBlend` and `roundness`, and in phase D the whole blend group. Every reader of a floor's or a flat roof's shape reads the resolved outline: its outline (`floorOutline`), its validity, its flush and drawn outlines, the flat roof's slab outline and drawn edge, parapets, railings, walking, Plan, the fit check, snapping, picking and the lot clamp. The edit handles read the stored points (a handle per stored point; joints have none).
7. **Pitched roofs** draw with their stored bulges and Sharp points, as today; they keep `smooth`, `smoothBlend` and `roundness` unused, and get them back when the style is flat again. Their card says "Smooth points and Roundness: flat roofs only".
8. **Curved floors.** A floor with a Smooth point is a curved floor as v19 and v42 have it: its curves do not flush to its own level's walls; its straight edges (its resolved outline's edges with bulge 0) take free wall ends' faces (v42 F2b).
9. **Valid.** An outline whose resolved curve crosses itself is refused, as today ("A floor can't cross itself"; a roof's own message), for every edit, Smooth and Sharp switches included.

### The edit tools (phase B)

10. **Smooth or Sharp.** In edit mode (Tab), a double-click on a point's handle of a floor or a flat roof switches that point between Smooth and Sharp: one undo step, "Smooth point" or "Sharp point". On a pitched roof: refused, "Flat roofs only". On a finger: a double tap. Voids: nothing changes.
11. **The ring.** A Smooth point's handle wears a ring round it, in the handle's colour.
12. **All at once.** The floor card and the flat roof card get "All points smooth" and "All points sharp" (one undo step each; refused like rule 9).
13. **Bend handles** show only on edges between two Sharp points.
14. **Bend steps** (round 2 Q7). Dragging a floor's or a roof's bend handle moves in 5 cm steps, 1 cm with Shift held (voids and walls keep 0.25 m: not asked); within half a step of the chord the edge is straight; the half circle stays the limit; the snap to the smooth bend (Object snap, off with Ctrl) and a wall's matching curve (roofs) are kept.
15. **The +.** In edit mode, with a floor or a roof selected, a small + follows the pointer along its drawn edge while the pointer is within `EDGE_REACH` (0.3 m) of it, not within `NODE_REACH` of a point and not on a bend handle; a click adds a point there, as the double-click on an edge does today (which stays). The new point is Smooth when the edge has a Smooth end (the curve then kept near the new point only), else Sharp, the arc split on its own circle (`subBulge`). Built: a new Smooth point is checked as any edit is (rule 9: crossing, the lot); the two halves of an edge with a Smooth end store no bend (the stored one, unused, goes with the edge it belonged to). The + is a handle to the group gestures (it is a mesh with a raycast of its own), so a press on it neither slides nor box-selects nor deselects; the point and bend handles of a floor are picked before everything, as every other handle already was, so the + always sorts behind them. The + reads the pointer on the shape's own level (a floor's meshes are lifted to its level's base), shows only on a shape that can gain a point (never a gable, shed, butterfly or cone roof), and hides after an undo until the pointer moves. A double-click's second press, within half a second and 30 cm of a click on the + that added a point, is the +'s and does nothing, so nothing behind it hears it (the shape stays selected).
15b. **Arrows** (my call). The pull and side arrows on an edge with a Smooth end move its two points as today; its drawn curve is worked out again from them.
16. **Draw smooth.** The Floor tool and the Roof tool get a "Smooth" choice (the Roof tool's only while its style is flat; else shown off with "Flat roofs only"). With it on, every clicked point is Smooth and the preview draws the resolved curve; the outline closes on its first point as now. The choice is kept for the session.

### Roundness on one part (phase C)

17. **The card.** The floor card and the flat roof card get "Smooth blend" (a switch) and, while it is on, "Roundness" (0 to 3 m, steps of 5 cm). New parts start off. Room floors (made from walls) have neither.
18. **Rounding.** A part with Smooth blend on and Roundness above 0 is drawn from its drawn outline (a floor's after the flush, the walls below and the floors beside it; a flat roof's slab outline after its overhangs) with its corners rounded: a corner is a point where the outline turns 12° or more (`CORNER_TURN`; arcs are sampled in steps of at most 3°, so their samples never count); each corner gets one circular arc of the Roundness; where two corners' arcs would overlap along the run between them, the run is shared in proportion to what each wants, so a corner too tight takes the largest arc that fits (round 2 Q4). Arcs are sampled at most 3° a step. A shape is never bridged to another or thinned away: only corners change.
19. **Square where it touches.** A floor's corner within `ON_WALL` (1 cm) of a wall's footprint on its level stays square. A flat roof's corner, and an upper floor's corner that reaches over the walls below (v42 F2, `restingWalls`), round only as far as every point of those walls near that corner stays inside the rounded outline (where the outline is flush with the walls' outer corner, square).
20. **Unchanged when off.** Smooth blend off, or Roundness 0, draws exactly today's outline. Voids cut a rounded floor as drawn; holes keep their corners.

**Built (phase C).** `roundCorners` (floors/roundCorners.ts) does the plan geometry; `roundness.ts` reads the house for it.
- *Order:* each corner is first held by rule 19 (a square corner wants nothing; one that turns the way the outline winds wants no more than keeps every wall covered, the largest arc that does, found by halving), then the runs are shared (rule 18). Corners turning against the winding only add, so walls never hold them back.
- *Arcs:* sampled by angle, 3° or less a step. Where a run is curved, the arc takes the shorter of its two tangent lengths and the longer run meets it along its own tangent, so the outline never kinks. An arc may not cut off or run into another part of the outline (it takes the largest that does neither); if the result would still cross itself, the outline stays as it was.
- *The walls* are read as built: each footprint plus the piece a join adds past a wall's end (an L's outer square, a mitre's point), so a corner over a wall corner stops at the joined corner, never at a bare footprint's. A corner is "against" a wall when it lies within 1 cm of that, or inside it. My call: a flat roof's corner keeps its columns covered too, as it does its walls (what holds the roof up, as `edgeSupports` reads it).
- *Who reads it now:* `drawnOutline` (walking, the fit check, pits) and the floor meshes; `flatRoofOutline` (walking on a roof, roof cuts, the railing drop check) and the slab mesh. Still square, for phase E: a rounded roof's parapets and free-edge railings, the selection outline, snapping.
- *The card:* "Smooth blend" Off | On; while on, "Roundness" (0–3 m, 5 cm steps, typed values snap to them). Undo steps "Smooth blend on", "Smooth blend off" and "Roundness"; off keeps the Roundness, so on again rounds as before. A pitched roof shows neither (its Points row says why) and refuses with "Flat roofs only".
- *Fixed in review:* an arc as long as its whole run (beside a square corner) was walked one rounding error past the next corner and came out a chamfer; now it is the arc. The coverage test also refuses a wall band that crosses the path round the corner without a point inside the piece, and a wall round the corner itself (the corner stays square).

### Smooth blend across floors (phase D)

21. **Blend group.** Floors on one level, drawn (not hidden), Smooth blend on, at the same height (within 1 mm; a platform at another height keeps its step), whose drawn outlines touch or overlap, chained: they fuse. A floor with Smooth blend off never joins; a blended floor's corner that touches it stays square, as at a wall.
22. **The fused shape.** The group's union is rounded by rule 18; at each corner the radius is the larger Roundness of the floors its two runs lie on. Each floor draws its own share: the rounded union cut to its own region, plus, at a corner where two floors meet, the fill split down the corner's middle, each half drawn by the floor whose edge it runs along, in that floor's own paint (round 2 Q3, as v43 Q1). Where floors overlap, each draws as today. Separate floors stay separate.
23. **Readers.** Walking, Plan, the fit check and the slab under each floor read its share.

**Built (phase D).** `blendedOutline` (floors/blend.ts) is the last step of `drawnOutline` and of the floor meshes' outline.
- *The group* is found from each floor's outline before rounding (`grownOutline`: flushed, and over the walls below), chained by touching (overlap, or within 1 mm). Points within 1 mm of another member's edge are put on it first, so outlines a hair apart join along it rather than leave a slit. Floors touching at one point fuse, and that corner stays square on both.
- *The union* is polygon-clipping's, on a 0.1 mm grid (as the roof cuts), tidied (points within 1 mm made one, points on a line dropped, so the grid's slivers never read as corners), then each of its rings rounded: a hole's corners fill (its solid is outside it), and no arc may cross or cut off the union's other rings. Rule 19 holds as for one floor: walls on the level and every floor outside the group keep a corner square (rule 21's last sentence, a lone blended floor included), the walls below keep an upstairs corner covered.
- *Who owns a run:* the member whose outline it lies on 5 mm from the corner; of overlapping members, the later (the one drawn on top, as `floorCuts` has it). A fill's two halves (split by the line from the corner to its arc's middle) go to the owners of its two runs.
- *Each share* is the member's outline cut by the rounded union, with its halves added, as one plain ring. If the clipper gives up, or any share comes out in pieces, with a hole or crossing itself, the whole group draws its outlines unrounded (one warning), so no floor falls back alone and leaves a crack.
- *Remembered* per house (houses are never changed in place once asked): each level's grown outlines and each group, worked out once for all its members. A dragged floor is worked out with its group in the house as it would be, each time; the other members keep their stored shares until the drop (phase E's latch decides the live case).
- *Cost found in review (phase C):* `isSimplePolygon` now sweeps along x instead of testing every pair (same rule): a 2,000-point rounded outline took 15 ms in the old final check alone, about 1.7 ms now in all.
- *Fixed in review (phase D):* points a hair apart are made to meet in doc order (an earlier floor never moves; a later one's points go onto its edges and its points into the later one's), so two outlines never trade places and leave a slit. A run two floors share takes the larger Roundness (rule 22), the fill's half still going to the one drawn on top. A fill's half is cut from the rounded union with the floor's own outline (a wedge past the arc's middle and a 1 mm strip back over the run), so the share is one piece even on a slanted run.
- *My call: an inlay keeps its corner.* A member lying wholly inside the others (a rug in a corner) is kept covered as a wall would be, so the corner it sits in stays square and it is never cut away; the rest of the group rounds. Two floors alike (one duplicated in place) are not inlays of each other: they round as one.

### The readers (phase E)

24. **Railings.** A railing along a floor's edge follows its drawn curve and rounding; "Railing on free edges" lays its runs on them (round 3 Q1).
25. **Snapping and picking.** Object snap takes the drawn (rounded) outline's edges and the stored points (round 3 Q7). The edge hover, the + and the double-click to add a point read the resolved curve.
26. **Dragging** (round 3 Q6). While a point, an edge or a whole part is dragged, the rounding and the fused shape follow live; once working them out for the dragged part's group takes over `BLEND_LIVE_MS` (5 ms) in one frame, the group draws its resolved outlines without rounding for the rest of that drag (latched, so it never flickers), and rounds when let go.

**Built (phase E).**
- *Railings (rule 24):* "Railing on free edges" lays a rounding floor's runs on its drawn outline, and a rounding flat roof's on its parapet line: the parapet edge rounded alongside the slab's rim (`roundAlongside`: each corner by the rim arc's radius less how far in it lies, so the two arcs share a centre). A railing linked to an edge takes its edge's stretch of that outline (`stretchAlong`): the points nearest the edge, from halfway round one corner's arc to halfway round the next, so the railings on two edges meet. `parapetsOf` still finds parapets inside the square edge. With Smooth blend off every railing stands where it did.
- *Snapping and the outline (rule 25):* a rounding floor offers its drawn outline's edges, a rounding flat roof its node outline rounded alongside the slab, as one chain: its pieces hold the pointer at their ends (no gaps on the outside of a bend) and two of them never make a crossing to catch. Remembered per house (asked on every pointer move). The selected floor's outline is its drawn, rounded one; a roof has no outline line (its handles), so nothing changed there.
- *Dragging (rule 26):* a blended floor being dragged (a point, a bend, or an edge by its arrow) shows its live shape in a small store (`blendDrag.ts`); every blended floor of its level that is in its group, or within 0.5 m of where it is or was, follows it, all reading one house per move (`dragHouse`), so the group is fused once per move. An arrow pull of a blended floor is drawn by the floor itself, rounded, with the drag fill over it (no outline ghost of its own); the arrows let go of it when they go away mid-pull. A flat roof rounds its edit draft (point, bend, arrow) as it is drawn. A group moved, turned or pasted shows each blended floor's ghost as the shape it takes where it lands: rounded, fused with the floors it meets there (outlines before they reach the walls; `groupLanding.ts`); the floors still standing keep their shapes until the drop. The ghost latches as a drag does: once working the landing out is slow on two moves in a row (a group of some 36 blended floors or more), it traces the floors' plain outlines for the rest of that gesture. Only working a move out afresh is timed. *My call:* the drag latches after two slow moves in a row, not one ("in one frame" as asked), since one move alone can take 5 ms while the code warms up (seen once after a hot reload; after a fresh load two cold moves took 2.0 and 1.4 ms, and a warm move of a two-floor group 1-2 ms, dev build).
- *Commits* now give the house fresh floors and columns records too (store.ts), so readings kept by house (blend.ts, roofCover, the snap outlines) are taken again for the committed house.
- *Fixed in review (phase E):* a linked railing's stretch reads each point of the rounded outline a hair ahead along it, so a corner kept square goes to the edge it runs on next: the last stored edge between two square corners keeps its railing, and its neighbours stop at those corners (they ran halfway along it). Stretches carry no piece of no length. A piece of a rounded outline meets another snap line only on itself, never on the endless line through it (a wall line beside a rounded corner caught false crossings). While a drag is latched, a floor that only came near keeps its own rounding; the slow-move count is per floor. Fusing a group afresh measured 3.1 ms for a 4 by 4 grid of floors and 3.6 ms for 5 by 5 (2.8 and 3.5 ms before phase E; node, one run).

### Unchanged (golden)

27. With no Smooth point and Smooth blend off everywhere, every floor's and roof's outlines, drawn outlines and meshes are exactly main's (golden tests taken from main `b50ea4b` before any change). Old saves load unchanged.

### Not in v46

Rounding pitched roofs; a roundness handle per corner; voids with Roundness or Smooth points; free curve handles; a column flaring into a floor; the follow pairs (v48); textures that never show a repeat (v47).

Right when: the user's grey path drawn as floors with Smooth blend on reads as one fluid shape with no hard corners; separate floors stay apart and a thin path keeps its shape at any Roundness; a double-click makes a point Smooth and the curve flows through it; Draw smooth draws a flowing outline; working out a blend group takes under 2 ms and dragging holds 20 FPS on the test houses; golden tests hold; all checks pass.

## v47: Textures that never repeat (the user's answers, 2026-12-20 and 2026-12-21; DECISIONS "v47 ... round 1" to "v47 round 3"; RESEARCH-TEXTURE-TILING.md)

Why: a photo texture tiled over a large surface shows its copies as a grid (the street's asphalt from above, plain brick's dark bands every 1.4 m). Built in five phases, each tested and committed on its own: A the switch and the save, B hex tiling on WebGL, C on WebGPU, D the switches in the cards, E the slow variation.

Words: **Hex tiling** draws a texture from hexagonal tiles, each reading it at a random shift (and turn), blended at their borders, so no copy lines up with the next (Mikkelsen 2022). A texture **turns** (each tile also at a random angle) or **only shifts** (a texture with grain or streaks). A surface's **default** is what its texture's entry says (rule 3) until the user flips its switch.

### The switch and the save (phase A)

1. **Types.** `CatalogTexture` gains `hex?: boolean`: absent = the texture's default (rule 3), written only once the user flips the switch, and kept by Scale and "Turn 90°". Picking another texture clears it (a part's pick, the brush's). `StreetContext` gains `hex?: false`: absent = on, written only while off.
2. **Save v29.** Versions 1-28 load unchanged: every surface at its default, the street's switch on. From v29 a texture's `hex` other than a boolean is dropped, and a street's `hex` other than false. A v29 save round-trips both.
3. **Defaults** (`hexDefault(entry)`, `src/features/textures/hexRules.ts`, pure). On for an entry with a stochastic category (asphalt, concrete, plaster, plaster-concrete, sand, gravel, rock, snow, terrain) and none of the grid categories (brick, tiles, wood, raw wood, roofing, bark, metal, cobblestone, leather, fabric and its kinds) and none of the grid tags (masonry, stonework, stone wall, blocks, tiles, pavers, paving, slates, patterned and stamped concrete, and the like: a regular grid defaults to off, DECISIONS v47 round 2 Q6). It turns unless a tag says it has a direction (striated, stratified, grooved, wavy, tracks, brushed, and the like). Short hand lists of ids override either answer; the borderline sheet (rule 16) fills them. An id the list does not hold draws as its finish anyway (v40), so it has no default.
4. **Compared.** Two textures are the same only with the same `hex` too (absent and true differ: one follows the default, the other does not). The material cache key holds it.
5. **The brush.** The brush's texture carries `hex` like a part's: picking a texture in the panel clears it, a pick-up loads the part's, a stroke paints it.

### Hex tiling drawn (phases B and C)

6. **The method** is RESEARCH-TEXTURE-TILING.md's: Mikkelsen's lattice (one tile a texture copy across), weights to the power 7, the luminance metric at 0.6, contrast 0.75 for colour and roughness and 0.5 for normals; normals blended as height derivatives, each turned back by its tile's turn; every sample with explicit gradients so the tile borders keep their mip. The hash is three's `mxHextileHash` (arithmetic only), written once in GLSL (WebGL) and once in TSL (WebGPU), so both renderers put the same tiles in the same places.
7. **What.** A catalog texture with hex tiling on: its colour, normal and roughness maps. The street, with its switch on: the asphalt and the kerb's and driveways' plain concrete (colour and normal), turning; the sidewalk (scored joints) never. A texture that turns turns each tile anywhere in ±180°; one that only shifts, not at all.
8. **Off** draws exactly today's tiling. The Classic look draws no photo maps, so there the switch changes nothing.
9. **Shaders.** Each renderer has one hex-tiled catalog shader: how far a tile turns is a value per material (a uniform on WebGL, a userData reference on WebGPU), so a turning and a shifting texture share it and draw differently. A hex-tiled material keys apart from a plain one on both renderers (WebGL: its onBeforeCompile; WebGPU: a numeric mark set on every finish material when it is made, with the node slots, so the order of its own properties never changes). What is compiled ahead (catalogShapeCopy, Bounced light's probeMarkedCopy) keys as what is then drawn. Three's shadow pass reads a material's colour node on its own material (WebGPU): there the hex colour is plain white.
10. **The same on both.** At one pose, WebGL and WebGPU draw the same tiles: the pictures match tile for tile.
11. **The colour holds.** A hex-tiled surface averages the colour the plain one does (the spike: within 1/255), so Bounced light's stored means stay true.
12. **Cost.** Measured with GPU timers at the worst case (dpr 1.75, an edit refresh with Bounced light, asphalt filling the frame): over about 1 ms a frame, roughness drops out of the hex tiling first.

### The switches (phase D)

13. **The texture card.** Under Scale, "Hex tiling" Off | On, showing what the surface draws (its stored value, else its default); a press stores the value pressed: one undo step named for the part, as the texture's other edits are ("Wall hex tiling on", "Wall hex tiling off"). Shown once the list is here and holds the id. The paint brush's card has the same row, for the brush's texture (no undo: the brush is not the house).
14. **The Site card.** With a street, "Hex tiling" Off | On after Street style: one undo step, "Street hex tiling on" or "Street hex tiling off".

### The slow variation (phase E)

15. **Every catalog-textured surface and the street's surfaces** (New look, texture drawn, hex tiling on or off) is drawn brighter and darker by up to 7% (my call within 5-10%) over a few metres: smooth value noise over the surface's own metres (its UVs times its unit, so it moves with the part and ignores the texture's scale), two octaves (4 m and 1.6 m), centred on zero so the average colour stays. The same noise on both renderers. No switch.

### The report

16. **With the report:** pictures of the kerb and driveway concrete; a sheet of the borderline textures (rock, cobblestone, concrete with panel joints, coursed stone) plain beside hex-tiled, for the user's verdict on their defaults; the cost (rule 12).

### Unchanged (golden)

17. A house with no catalog texture and no street draws exactly as main. A texture whose switch is off draws today's tiling (until phase E's variation, which is on every textured surface). Old saves load unchanged.

### Not in v47

A switch per texture id (flipping every surface wearing it); a separate switch for turns; a switch for the variation; hex tiling on the sidewalk, the drawn patterns or the kinds' own photo maps (v31); sliders for the blend; the follow pairs (v48).

Right when: at the spike's poses the asphalt and a stochastic catalog texture show no repeat grid on WebGPU and on WebGL, and the two renderers' pictures match tile for tile; flipping the switch changes only that surface and survives a save, a reload and undo; old saves load and look as before; the worst case costs about 1 ms a frame or less (else the fallback, reported); all checks pass and a reviewer has been over the diff.

### As built (2026-12-21)

- **The lattice** is Mikkelsen's with regular hexagons: the skew `(s.x - s.y/sqrt3, 2s.y/sqrt3)` after the scale by 2*sqrt3, the inverse of the centre `(v.x + v.y/2, v.y*sqrt3/2)`. The first build skewed by its transpose, so tiles came out sheared and turned about far points; the reviewer found it, and `hexGL.test.ts` now checks the spacing (1/2*sqrt3 between neighbours) and that a pixel's strongest centre is within 1/6 of it.
- **Parity (rule 10):** band-passed pictures (2-10 px) from the two renderers correlate at r 0.91 (asphalt from above), 0.93 (down the road at eye height, with the street's switch on from load and flipped on later alike) and 0.87 (the cracked-concrete wall), against 0.05 or less for a picture moved a few pixels.
- **Cost (rule 12):** WebGL, RTX 3060, a 1200x800 canvas at dpr 1.75 (2100x1400, 2.9 MP), asphalt filling the frame, GPU timer per full-screen pass: hex tiling 0.98 ms, plain with the variation 0.44, three's plain 0.28. So hex tiling adds about 0.54 ms over a plain textured surface and the variation about 0.15 ms. A full-HD window at dpr 1.75 (6.4 MP) scales that to about 1.2 ms: on rule 12's line, so the fallback is put to the user rather than taken. The GLSL is written without arrays: with them hex tiling added about 1.5 ms, not 0.54. WebGPU, the default renderer, did not resolve: its timestamps are quantised to about 0.066 ms and swung 2.7-7.9 ms for the same work, and every variant read about 0.40 ms a pass. The edit refresh with Bounced light was not measured on its own.
- **The variation (rule 15)** reaches the sidewalk too (the street's surfaces); only its hex tiling is off.
- **WebGL and a look change:** a material whose hook changes (New to Classic and back) has its program disposed, so three compiles it again with the hook's uniforms (`hexTurn`, `surfaceUnit`); three reuses the uniforms from a program's last fresh compile, so without this the hex shader lost them. Found by the reviewer.
- **The street on WebGPU** reads its maps at `uv / tile`, ignoring a map's offset or rotation. Today's street maps have neither, so it matches; a street map with an offset would need it.
- **The borderline sheet (rule 16):** of six textures near the rule's line, `rock_face` (on), `concrete_slab_wall_02` and `japanese_stone_wall` (off) are right. `concrete_wall_001` starts on but its board lines scatter into short sticks when hex-tiled (suggested: hand list off). `plaster_stone_wall_01` starts off (its id says stone_wall) but repeats plainly, and hex-tiled reads right (suggested: hand list on). `cobblestone_embedded_asphalt` starts on and its cobbles turn: left to the rule. The user said yes to both suggestions ("Fix both, then push"), so `plaster_stone_wall_01` is on the on list and `concrete_wall_001` on the off list; 274 of 885 still start on.

## v48: Parts that follow a shape (the user's answers, 2026-12-20 and 2026-12-21; DECISIONS "v46 parts that follow a shape: round 1", "v46 round 4", "v48 the follow pairs: round 1" to "v48 round 3")

Why: a terrace along a wall, a canopy over it, posts under a balcony, the same floor on the level above: today each is drawn by hand and goes out of step the moment the shape it copies changes. A follower is made from a shape with one press and keeps following it.

Words: the **source** is the wall, floor or roof a follower follows; a **follower** is the part (a floor, a roof, a row of columns, or screens) made from it; a **pair** is a source kind and a follower kind (Wall → Floor). A follower is **linked** until Unlink. A **free edge** of a floor or roof is a stretch no wall of its level runs along (`freeRuns`, as "Railing on free edges" reads it). A wall's **run** is the walls joined to it end to end through corners where exactly two walls meet, up to a T or an open end.

### The link (phase A)

1. **Storage (save v30).** The house gains `followers?: Record<Id, Follower>` (absent = none, written only while there is one). A follower record holds its `pair`, its `source` id and the pair's own settings (rule 14). Every part it makes carries `follower: Id`. Saves 1-29 load with no followers and look as before. From v30: a follower whose source is missing or of the wrong kind, or whose pair is unknown, is dropped, its parts kept as they are; a part naming a follower that does not exist, or of the wrong kind for its pair, loses the field. Opening a save moves nothing (as v42 R6).
2. **Settled on every commit** (`settleFollowers(before, draft)`, in the commit before `followEdges`, so a railing on a follower follows the follower's new shape). Each follower's parts are worked out from its source as the draft has it, sources first down a chain. The parts it already has are reused in order (their ids, finishes, hidden and locked flags, and every field the pair does not decide kept); new ones are made like the first (or with the tool's defaults when it has none); the rest are removed. A follower whose source is gone is dropped and its parts stay as ordinary parts (rule 8). The change and its followers are one undo step.
3. **Chains.** A follower's part can be a source. A follower whose source is (down the chain) one of its own parts is dropped on load and on commit; a Follow press can never make one.
4. **The Follow row** (DECISIONS v48 round 1 Q1): in the card of one selected source, "Follow" with a button per pair: Wall: Floor, Roof, Columns, Facade; Floor (and platform): Floor above, Roof, Columns, Facade; Roof: Columns, Facade. A press adds the follower with its defaults as one undo step ("Follow: Floor", "Follow: Roof", "Follow: Columns", "Follow: Facade", "Follow: Floor above") and selects it. A button is greyed with its reason when the follower would come out empty: "No free edges", "Add a level above first", "Flat roofs only" where a pair needs one.
5. **A follower's card** is its kind's card, with the rows that edit its shape hidden (Points, Shape, Smooth points, Smooth blend and Roundness, side arrows), and a "Follows" group on top: "Follows: Wall" (or Floor, Roof), the pair's settings (rule 14), "Select source" and "Unlink". Selecting any part of a follower selects all of its parts (a row of columns, the screens of several free runs), as a group.
6. **No shape handles.** A linked follower's parts show no points, bends, side or pull arrows, and no move or turn gizmo; Rotate left/right, the R keys and a drag of the part are refused ("Follows its wall: Unlink to move it"). A box-selected group that holds a follower's parts but not its source moves without them.
7. **Unlink**: one undo step, "Unlink": the record goes, its parts lose `follower` and stay exactly as drawn, now ordinary parts with their handles. A floor or roof keeps every point and curve it was drawn with (a rounded corner is a curved edge, rule 12).
8. **Deleting.** A source deleted: its followers' records go, their parts stay as ordinary parts at their last shape (as linked railings). A follower's part deleted: all its parts and its record go. Deleting a level deletes the parts on it, and a follower whose parts were all on that level goes with them. Undo brings everything back.
9. **Copy, paste, Duplicate, mirror** (round 1 Q5): a follower is copied with its parts only when its source and all its parts are in the clip (the copy's source and parts are the copies); a follower's part copied without its source is an ordinary copy; a source copied alone has no followers. Mirroring a group mirrors each follower with it: a wall follower stays on the face it was on, which a mirrored wall keeps on the same side (as its finishes, v8 Q14).
10. **Seeing the link** (round 2 Q6): selecting a follower's part outlines its source with a faint glow. The source's card lists "Followed by", one row per follower ("Floor", "Columns", ...), a press selecting its parts; a follower that draws nothing (rule 13) shows its reason in its row with a Remove button (its record goes, one undo step).
11. **Lock and hide** per part (round 2 Q8): a locked follower still follows its source (the lock stops the user's own edits, not the link); hiding a source hides none of its followers.

### The shape followed

12. **A floor source**: its own outline as drawn alone: its stored points with Smooth points worked out (resolveSmooth), its corners rounded by its Roundness as `roundFloor` rounds them (corners against its level's walls square), before the flush to walls and before the fills it shares with the floors it fuses with (round 2 Q2). A follower floor or roof stores that outline as points and curved edges: a rounded corner becomes an edge bent as its arc. **A flat roof source**: its slab outline (overhangs out) rounded as drawn. **A pitched roof source**: its outline pushed out by its overhangs, sharp. **A wall source**: the face on the follower's side (thickness and offset in), its curve included; on a run, the faces of the run's walls joined at their corners (mitred).
13. **As much as fits** (round 3 Q5): a follower draws what fits and no more: a strip inside a curve tighter than its width narrows to the curve's centre; a run that folds onto itself is trimmed where it overlaps; an outline that comes out empty, crossing itself or with no free edge draws nothing. A follower that draws nothing keeps its record (rule 10) and its parts come back when there is something to follow.

### The pairs and their settings

14. Each follower's settings, in its card's "Follows" group (lengths in metres, as the app's other fields):

| Pair | What it makes | Settings (default) | Phase |
|---|---|---|---|
| Floor → Floor above | a floor on the level directly above, the source's outline | Inset (0; + pulls the edge in, - pushes it out) | A |
| Wall → Floor | a strip along one face, the face's whole length, on the floor of the wall's level | Side (outside face; else Side A), Width 1.2, Along (This wall) | B |
| Wall → Roof | a flat canopy out from one face at the wall's top | Side, Depth 1.2, Along; Style Flat or Shed (rule 16) | B |
| Wall → Columns | a row out from one face, as tall as the wall | Side, Set out 1.2, Spacing at most 3, Along | B |
| Wall → Facade | a screen out from one face, the wall's length, as tall as the wall (v46 round 4 Q2) | Side, Set out 0.6, Along | B |
| Floor → Roof | a roof over the floor's outline on its level's wall tops | as the Roof card (Roof tool defaults) | C |
| Floor → Columns | posts round its free edges | Set in 0.15, Spacing at most 3 | C |
| Floor → Facade | a screen on its free edges, set in, as tall as the storey (v46 round 4 Q3) | Set in 0.1 | C |
| Roof → Columns | posts under its free edges | Set in 0.15, Spacing at most 3 | D |
| Roof → Facade | a screen hanging under its free edges (v46 round 4 Q4) | Depth 1 | D |

15. **Floor → Floor above** (round 1 Q9): the level directly above the source's (`hasLevelAbove`); none: the button is greyed ("Add a level above first") and an existing follower draws nothing until there is one. The follower floor stands at that level's floor (height 0), its finish the Floor tool's default. A positive Inset that leaves no floor draws nothing.
16. **Wall pairs** (rounds 1 Q8, Q10, Q11 and 2 Q1, 3 Q2, Q4): Side starts on the wall's outside face (`outsideSide`), Side A (left) when it has none; Along "This wall | Whole run". Heights are the wall's own top (low and tall walls included; a wall rising to a pitched roof counts at its level's wall height); along a run, the lowest top. The strip lies on the floor of the wall's level, its ends square with the run's ends. The canopy is a flat roof at the wall's top (the Roof tool's flat defaults, no overhang), Style Flat | Shed: Shed only on one straight wall (its outline a rectangle), its high edge on the wall; else greyed "Needs one straight wall", and a Shed canopy that no longer fits draws flat and keeps Shed to go back to. The column row and the screen stand on the wall's level's floor.
17. **Roof followers of a floor** (round 3 Q1): the Style row offers what fits the outline (`styleFits`), the rest greyed with their reason; a source changed so its style no longer fits draws flat and keeps the style to go back to. The roof's other settings are the Roof card's own and stay its own.
18. **Columns** (round 1 Q11, round 2 Q9, round 3 Q3): one at every corner of the line (a run's ends, a free run's corners and ends) and evenly between, the fewest that keep every gap at most Spacing; along curves by length. Section and width the Column tool's defaults. Floor → Columns: under a floor above its level's floor (a platform or an upper level's floor), from the level below's floor (the ground on the ground level) up to the floor's underside; on a floor at its level's floor, from it up to the level's wall height. Roof → Columns: set in from the roof's outer edge (overhang in), from its level's floor to the roof's underside above each column; a roof resting on walls all round has no free edge. Not aware of doors or windows.
19. **Screens** (v46 round 4): a following screen is a railing of kind screen, one per free run, starting with the Slats preset as a new screen does, taking any screen preset after. Its height: Wall → Facade the wall's top (rule 16); Floor → Facade up to the level above, else 2.4; Roof → Facade Depth down from the roof's underside, at most to its level's floor.
20. **As an ordinary part** (round 2 Q4): a follower's parts are drawn, fused, walked on, measured, fit-checked, snapped to and painted as any part of their kind; what the pair does not set (finishes, glass, slab thickness, column section) starts at its tool's default and stays the user's. A floor or roof follower has no Smooth blend, Roundness or Smooth points of its own while linked (round 2 Q3). Nothing else is added (no railing): its card offers what its kind offers.

### Dragging

21. While a source is dragged its followers follow live if the house holds 20 FPS; otherwise they keep their place and catch up when the drag is let go (round 2 Q7, v43's rule).

### Unchanged (golden)

22. A house with no followers: every part, outline and mesh exactly as main; saves 1-29 load and look as before.

### Not in v48

Column rows aware of doors and windows; Roof → Floor and Roof → Roof; Smooth blend or Roundness on a linked follower; automatic railings; followers in Repeats (a Repeat's copies carry none); a new tool; pitched roofs on rounded outlines; a column height per wall along a run.

Right when: each pair, made from its card, follows its source in the same undo step through moving, bending, adding a point, Roundness, a wall's height and a level's height; a chain of four parts updates in one undo step and no follower follows itself; Unlink leaves an ordinary part with the same drawn shape (within 1 mm); delete, copy, paste, Duplicate and mirror as rules 8 and 9; save and reload keep the links; saves 1-29 load unchanged and a house with no followers draws exactly as main (golden); settling followers takes under 2 ms a commit on the 40-room house with 20 followers; dragging a source holds 20 FPS on the test houses or its followers catch up on release; both renderers draw them with no console errors; all checks pass and a reviewer has been over the diff.

### As built (2026-12-21)

Built in five phases on branch v48 (DECISIONS "v48 phase A" to "v48 phase E as built"), each with its tests; a reviewer went over phases A-B and again over C-E (DECISIONS "v48 review fixes").

- **Rule 9 (mirror):** a wall follower keeps the face it was on through a mirror and a turn, as a wall's finishes do (v8 Q14): `placeWallShape` stores a mirrored wall reversed, so its left face stays its left face; a half turn onto its own line is no join (repointWalls checks the length).
- **"This wall" (rule 16)** follows the wall's straight run across splits and the partitions that meet its far face: one straight wall drawn in two pieces is one wall to a follower. Whole run carries on round corners.
- **Rule 13, as much as fits:** no row of columns and no screen is drawn past a curve's centre (the line pushed past it has no inside): "Does not fit".
- **Rule 18 (posts on a platform):** posts stand on a platform's top up to the level's wall tops, as a column placed there does; under a floor only on an upper level, on the level below up to the slab, its free edges judged by that level's walls (END-LIST 25 asks the user).
- **Roof → Columns and Roof → Facade:** along the roof's free edges (its drawn line less where a wall of its level stands under it), at the outer edge as the roof is built (overhang from `eaveSupports`: a flat roof's support, a pitched edge's wall face or half a wall), Set in (posts) or 5 cm (screen) back in; on a rounded flat roof, rounded alongside the slab. Only under the roof: no post where no roof is above it, and a screen cut to the stretches under it (an acute corner the slab cuts off, a Set in deeper than the roof), read between its points where both ends are past the slab. Each post reaches the lowest underside over its footprint (none under 0.5 m, at most 6 m); a screen hangs Depth from the lowest underside along it, to the floor at most, so under a rake it leaves the triangle above open.
- **Posts that follow a roof never shape a roof:** what holds a flat roof's edge up (`edgeSupports`) and what its rounded corners keep covered (`roofCover`) leave them out (`roofs/ownPosts`), any roof's, so two roofs side by side, each with posts, settle; unlinked, they are ordinary columns again (END-LIST).
- **A roof part the settle reshapes** drops dormers that no longer fit and carries its parapets with its top, as a roof edit does; no toast (END-LIST).
- **Rule 21 (dragging):** followers catch up on release, in the same undo step; live following during a drag is not built (END-LIST 26 asks the user).
- **Speed:** settling 20 followers of every pair (five on roofs with free edges) on the 40-room (98-wall) test house takes a median of about 1.8-1.9 ms a commit (node), some batches over 2 ms on a busy machine.
- **Settle order:** a roof's posts and screens are settled after every other follower, as they read the posts the others stand (rule 2's sources still first).
- **Rows between walls:** a free line too short for a post clear of the walls at both its ends gets none.
- **Golden (rule 22):** the reference houses, the big house and the reference folder's houses open, save and commit unchanged (`v48Golden.test.ts`); saves 1-29 load as before (their save tests).

## v49: Roofs that set themselves up (the user's answers, 2026-12-21; DECISIONS "v49 round 1" to "v49 round 3")

Why: a roof drawn over a room goes out of step the moment a wall moves; a lower roof against a taller wall runs into the room behind it; a floor on an upper level is drawn point by point over a room that is already there; a slope's pitch is set only in its card. v49 links roofs and floors to rooms, roofs a room or a level in one click, stops a lower roof at the taller wall, and puts a pitch handle on every slope. First, three of v48's misses.

Words: a **room** is a closed space the walls of a level walk round (walls/rooms, worked out each time, never stored); a **room follower** is a roof or floor linked to one (pairs Room -> Roof and Room -> Floor); a **taller wall** of a roof is a wall of the level standing on the roof's own (`hasLevelAbove`) that is not one of its own level's walls (`wallsAbove`).

### v48's misses (phase 1, round 1 Q4)

1. **A strip or canopy stops at walls**: a wall follower keeps what lies clear of the walls of its level (a canopy: those at least as tall as its top), the piece along its face; an inside strip's ends stop at the end walls' faces.
2. **No post inside a wall** that crosses a free edge: a post row's line is cut where a wall reaches it, a post each side, clear by half its width.
3. **A dormer a settle takes off** a roof that follows shows the roof edit's toast.

### Rooms (phase 2, round 2 Q1 to Q4, round 3 Q1, Q2)

4. **The link (save v31).** A room follower stores the level its room's walls stand on and those walls, each with the side the room lies on (read from the way the room's boundary walks it). Saves 1-30 load with no room links and look as before.
5. **Following**: moving, bending or thickening the room's walls reshapes the part; a wall added inside leaves it whole over both halves; it never grows into a neighbour. A wall of the room gone (the room opens or merges) leaves the part at its last shape, its card saying "Its room is open"; walls drawn back round it link it again. Each edge stays on the wall it stood on, so overhangs, a ridge and a shed's high side keep their walls through a move, a turn and a mirror.
6. **While linked** the part's points and side arrows are hidden; style, pitch, overhangs and thickness stay editable; its card shows "Follows: Room" with Unlink. Every wall of the room deleted, or its level: the link goes and the part stays as drawn. Copied with all its room's walls, the copy is linked to the copies; alone, unlinked. A Repeat's copies carry no link.
7. **Follow room**: a roof whose outline sits exactly on a room gets a "Follow room" button in its card (only where following leaves it exactly as it is); nothing links by itself.
8. **The Roof tool's Room mode** makes a linked roof; a room half or more under roofs of its level is refused ("Already has a roof"); a click on a drawn floor no room holds makes a Floor -> Roof follower. **Whole level**: one linked roof per group of touching rooms, over their outside outline, leaving out rooms already roofed or under the level above; the tool's style if it fits, else hip, else flat, saying why.
9. **The Floor tool's Room mode**, on a level standing directly on the one below: the rooms underneath show faintly, a click makes a linked floor over one, its edges at the walls' outer faces; a room already covered is refused ("Already has a floor"); on the ground or a level standing off the one below the mode is greyed with its reason. Whole level for floors as for roofs.

### Pitch handles (phase 3, round 2 Q6, round 3 Q5)

10. A round handle in the middle of each slope, halfway up it from its eave: a gable and a butterfly two, a shed one, a hip one (on its largest plane, setting all its slopes), a mansard its lower and its upper; none on a slope reaching less than 0.3 m up to it. Dragging it up makes that slope steeper, in whole degrees, each field's own range (15-60, a mansard's lower slope to 75), one undo step; the slope under the pointer stays under it. The gable's top arrow and the cone's arrow stay. A roof following a room keeps its pitch handles, top arrow and wedges; one following a floor its pitch handles and top arrow.

### A lower roof against a taller wall (phase 4, round 2 Q5, round 3 Q3, Q4)

11. An edge of a pitched roof with taller walls along the whole of it gets no overhang there: the slope, ridge and ends are cut flush at their face toward the roof, nothing through into the room behind; the eaves beside it running past the wall's corner stop at the same face; the slopes stay on their planes. Beams end at the face. Such an edge has no side arrow and no wedge, and is not a free edge (no follower's post or screen along it).
12. Not built (END-LIST 27): an edge the taller walls cover only in part (round 2 Q5 said half or more, round 3 Q3 the cut only as long as the wall) draws as before; a cone keeps its one overhang; a wall of the roof's own level rising past it is not read.

### Unchanged (golden)

13. A house with no room links draws as on main, every reference house too, except `v15`, whose shed now stops at the main house's wall (rule 11).

### Not in v49

The UI clean-up (v42 Q6, Q7, the v37 bar); the follow pairs' second round; one texture picker; roofs with holes; links on a Repeat's copies.

Right when: old saves load unlinked and every reference house draws as on main but `v15` (shown before and after); a room link holds through the room-link test's cases; a floor from the room below passes the fit check with no overlap; an edge under a taller wall is not a free edge; a settle stays under 2 ms; the usual checks pass, and the app runs in WebGPU and WebGL.

### As built (2026-12-21)

Built in four phases on branch v49, each with its tests and a reviewer's pass (DECISIONS "v49 phase 1 as built" to "v49 phase 4 as built").

- **Speed:** the 2 ms is not met: a settle takes 2.50-2.68 ms with v48's 20 followers and 2.74-2.85 ms with 15 room followers more (v48: 1.94-1.96), on v48's harness. The user, 2026-12-21: fine, tolerable up to 33.3 ms (END-LIST 28).
- **Rule 10:** the slope under the pointer is held by the slope's own plane at the pressed point; a gable's ball moves toward its eave as its ridge moves, a mansard's lower ball sideways as its break does (the user's eye).
- **Rule 11:** a gable takes the face as that edge's overhang; every other style's faces, and every end piece, are cut back to it, plumb: nothing inside the taller walls as built (their joins and the corners they share included), however far they run, nothing between the face and the edge along it, and nothing past the face outside the drawn outline beside it. The roof over the low room beside a wall's end stays, however the wall ends. Under a gable's stopped eave the slab is cut square to its slope as every gable eave is, leaving an open wedge under 5 cm deep below it; off its rectangle a gable stops only as far as its frame allows, and an off-rectangle shed's or butterfly's end strip keeps a corner up to 4 cm past the face, inside the wall (END-LIST 27). Off the axes the cut is true to the clipper's 0.1 mm grid. `v15`'s shed starts at x = 8.075, where it ran to 7.625.
- **Rule 9's fit check:** a linked floor over one room and Whole level over the rest, walls then drawn round them upstairs: no shared plane, gap, step, ledge or flicker (WebGPU).

## v50: The knife on any surface, and the New look's light (the user's answers, 2026-12-23; DECISIONS "v50 round 1" and "v50 round 2")

Built in five phases, in this order; if one has to slip to v51 it is the last (cone roofs). The user's yes to the plan: "Build it here".

### Look A (phase 1), New only

1. A white wall in full sun reads white, not blue; in shade it may lean cool. The cause is fixed, not only the numbers: picture A came from one daytime house.
2. Soft darkening where surfaces meet (ambient occlusion), in WebGPU and WebGL.
3. The film grain in New is light (about 0.08); Classic keeps 0.4. Classic draws exactly as before, in both renderers.
4. Rooms indoors are no darker than on main, with Bounced light off as well as on.
5. New becomes the starting look for a browser that has chosen none only after the user has seen look A on their own house and said yes: a separate last step.

### The knife on flat faces (phase 2)

6. The knife draws on the top of a drawn floor, a platform, a room's floor and a flat roof, as on a straight wall's face: points, or Rectangle or Circle, two clicks each. Rectangle lines up with the nearest edge of that floor.
7. A cut or solid made on a drawn floor or a roof belongs to it: it moves, turns, mirrors, copies and is deleted with it, and keeps its spot on it. On a room's floor it keeps its spot on the level.
8. Through on a floor goes through the slab and the ceiling under it. On the ground it goes down to the ground; a sunken floor is the tool for a pit.
9. A rectangle's or circle's size can be typed on the card. No railing round a floor hole: the Void tool makes those.
10. The walker meets a cut's outline as drawn, not its hull.

### The knife on slopes (phase 3)

11. The outline stays on one plane face of the roof, clear of ridges, creases and dormers. Rectangle lines up with the eave.
12. A push in goes square to the slope, a push out stands upright; a switch on the card changes either.
13. Through goes through the slope; a second stop goes on through a flat ceiling under that roof. The space between is not lined.
14. An edit that leaves a cut no place on its roof or floor removes it, with a message; undo brings it back.
15. A hole right through a roof has a Glass switch, on by default: a thin dark frame and a pane following the roof, with the windows' Glass card, clear double glass to start. The walker stands on it.

### The knife on curved walls and cones (phases 4 and 5)

16. On a curved wall the outline wraps along the arc, and is pushed towards the arc's centre or away from it.
17. On a cone roof the outline wraps the same way, clear of the tip; its glass is curved.

### Not in v50

The knife on ceilings and on placed shapes; railings round knife holes; bloom, god rays, haze and light moods, END-LIST 27 and the 2D cutter (END-LIST 30), all for v51.

Right when: rules 1 to 4 hold by day and at night, indoors and out, with Bounced light and photo textures, in WebGPU and WebGL; on the 40-room house New draws a frame under 33.3 ms and within twice Classic's render work (v21's budget); a floor hatch, a skylight, a chimney, a niche in a curved wall and a hole in a cone work on straight and turned houses over different slopes, thicknesses and curves, through save, load, undo, copy and move; the walker meets each hole as drawn; old saves load unchanged; the usual checks pass.

### As built (2026-12-23)

Built in five phases on branch v50, each with its tests and a reviewer's pass (DECISIONS "v50 phase 1 as built" to "v50 phase 5 as built"). Where it is narrower or wider than the rules:

- **Rule 4:** holds by day. At night Walk's corners take about 3% of a lamp-lit room's light, and no light was raised to hide it.
- **Rule 5:** open. New is not the starting look yet; the user has not seen look A on their own house.
- **Rule 12:** on a cone everything runs plumb and the card has no "Goes in" choice: a cone roof is one solid down to a level underside, with no even thickness to go square through.
- **Rule 13:** on a cone there is one stop. The hole ends level under the roof, and a flat ceiling there opens in the same push.
- **Rule 14:** a hand that moves or turns a roof's cut to where the roof has no room is refused, with a message, and the cut stays; so a skylight is not dragged off its roof (Delete, or Detach first). An edit of the roof itself removes it, as the rule says. A roof made a cone wraps its cuts and keeps them.
- **Rule 16:** an outline is measured on the wall's face, not its line. A face curved tighter than 0.1 m takes none, and neither push comes nearer the arc's centre than that.
- **Rule 17:** the outline wraps as paper does, so lengths, areas and circles stay true; it stays 0.1 m clear of the tip and goes less than once round. Curved panes are not traced with traced glass on; they draw as a curved wall's windows do.

## v51: Light moods, atmosphere and speed (the user's answers, 2026-12-23; DECISIONS "v51 round 1" and "v51 round 2")

The one speed limit is 33.3 ms a frame on the 40-room house at 2560 x 1440. A part that goes over it is made faster; nothing is dropped or cut back for it.

### First: the sun rays, tried (before phase 1)

0. A throwaway try of rays that light only the air inside the house, timed on a graphics card nothing else is using, with glow and haze timed beside it. It settles how rule 12 is built; its cost is brought down there, not found out in phase 4.

### Speed, and New to start with (phase 1)

1. The sun's shadow is drawn again only when what casts it or its light has changed. Every change shows its shadow in the same frame: a drag, a ghost, undo, the cutaway, a level, a hidden thing, a repeat, a loaded house, a part or texture that arrives late. What has changed is read from the casting meshes themselves, not from a list of the app's events, and a test compares the kept shadow with one drawn fresh after each kind of change. Both looks, both renderers.
2. With nothing moving for 2 seconds the page draws about 10 times a second; the next input, edit, camera move or arriving texture brings the full rate back in the next frame. What moves by itself (a gliding camera, Bounced light settling, the walker) counts as moving. `?fps` never rests. Resting must not be seen: how the film grain, which changes with every frame, behaves meanwhile is settled by looking at it in both looks.
3. New is the starting look for a browser that has chosen none, on a computer; a phone or tablet (touch only) starts in Classic, as New has not been tried there. A stored choice and `?look=` are kept.

### Night and the moods (phase 2), New only

4. The Sun card starts with four buttons: Noon, Golden hour, Overcast, Night. Each keeps the day and the place. Noon is 12:00. Golden hour is the evening quarter-hour nearest the sun at 8 degrees, or noon on a day it never climbs that high. Night is the first quarter-hour after dusk with the sun 12 degrees down, or midnight where it never sinks that far; picked, Night is drawn as night in either case. Overcast keeps the hour; picked in the dark, it goes to noon.
5. Overcast is weather: grey sky without blue, almost no shadow, flat light; after dusk a dark grey sky with no stars and no moon shadow, the lamps and windows lit as on any night. It stays while the time or the day is moved; Noon, Golden hour and Night clear it. A time moved by hand lets go of the mood; a day or a place changed while one is picked works its hour out again.
6. The browser remembers the last mood and the weather, and opens with them. Nothing of it is in the house or its save (still v32), and it reaches neither Classic nor the reference renders.
7. Night comes with the sun's height, eased over dusk, whether by the button or the slider: a full moon at a set angle with soft shadows (the sun's own light, so there is never a second one casting; since v53 the neighbours cast by it too), a deep blue sky with stars, the street lamps lit with a flat pool of light on the ground under each (drawn on the ground: no light of its own, so it lights no wall), and most of the neighbours' windows lit, the same ones each time.
8. At night a room with a roof, ceiling or floor over it and no lamp of its own has a soft warm light. It shares the pool of 8 lights with the lamps, nearest the viewer first, and reaches no farther than its room's far corner. Like the lamps' light it is not stopped by walls within that reach. Nothing is added to the house, and a lamp placed there takes its place.

### Glow and haze (phase 3), New only

9. Only what gives light glows: lamps, street lamps, lit windows, the moon, and the sun's disc when it is low. It is told by what it is, not by how bright it is drawn, as a white wall in full sun is about as bright as a lampshade; so no wall ever glows. Both renderers.
10. Haze is by distance beyond the lot, never by distance from the camera, so the house and its lot are clear from everywhere: faint at Noon, warm at Golden hour, grey in Overcast, blue at Night. Without a street there is nothing out there to haze.
11. An Atmosphere row in the Sun card, Off or On, On to start, remembered by the browser: Off takes the glow, the haze and the rays away and nothing else.

### Sun rays (phase 4), New, WebGPU, Walk

12. Sunlit air shows inside the house only, through whatever lets the sun in: skylights, windows, glazed doors, openings with no leaf. The air outdoors never lights up, so what is seen through a window keeps its colours. Light at Noon, strongest at Golden hour, none in Overcast or once the sun is down.
13. Built as the try before phase 1 settled it.

### Lower roofs and the 2D cutter (phase 5)

14. A roof's edge that taller walls cover only in part stops at their face as far as they run; past them it keeps its eave (END-LIST 27a).
15. A cone roof is cut flat at the face of a taller wall (27b).
16. A wall of the roof's own level that rises past the roof stops it as a wall of the level above does (27c).
17. A gable's eave stopped at a wall is cut plumb, so no wedge is left under it.
18. The dormers' cut and the two floor outlines still cut on plain metres go on the safe grid; polygon-clipping stays (END-LIST 30 closed).

### Not in v51

Rays in WebGL; the moon's real phase and place; rain, snow and fog; moods saved in the house; doors that open; another 2D cutter; the knife on ceilings and placed shapes; railings round knife holes.

Right when: each mood looks right on a street house and on a plain lot, from outside and in Walk, in WebGPU and (but for the rays) WebGL, with Bounced light on and off; dragging the slider past sunset lights the street and the rooms; no shadow is ever stale after any edit, drag, undo, cutaway or level change; a resting page answers the next input at once; with everything on, every mood draws the 40-room house under 33.3 ms a frame in Orbit and in Walk, also while the shadow is drawn anew every frame (a drag, the time slider); Classic's picture and every house file are unchanged; the four roof cases hold on straight and turned houses, and no other roof changes; the usual checks pass.

### As built (2026-12-23)

Built in five phases on branch v51, each with its tests and a reviewer's pass (DECISIONS "v51 phase 1 as built" to "v51 phase 5 as built"). Where it is narrower or wider than the rules:

- **Rule 8:** a room's light passes through its walls a little, as the lamps' light always has; a room under a hidden roof stays lit.
- **Rule 9:** in WebGL, too, nothing glows but what gives light; with the focus blur on, the haze is a pass of its own there.
- **Rule 12:** indoors is where walls close a room and something of the house is over it. Under an eave, a porch or an open car port the air stays dark.
- **Rule 14:** a taller wall's end no longer than the wall is thick cuts nothing.
- **Rule 15:** the rooms the taller walls close are cut out with them; past a wall standing alone only the eave goes. A round wall cuts nothing, nor does one under 1 cm into the eave. Where those rooms would leave nothing of the cone, the one holding most of it (a terrace it stands on) takes nothing.
- **Rule 16:** such a wall counts only when it was made taller than its level, and where it clears the roof along its whole stretch; a roof lowered onto ordinary walls is drawn as before. A room closed by such walls alone cuts a cone only where those the cone reaches stand higher than it does over that room.

## v53: Four country streets (the user's answers, 2026-12-23 and 2026-12-24; DECISIONS "v53 round 1")

Four kinds of street take the place of v45's five styles: the packed Dutch row, the tight Japanese street, the American suburb and the village lane. The whole neighbourhood is of one kind.

### Real sun shadows (phase 1), New only

1. The neighbours' houses, garden walls, lamps and trees cast the sun's own shadow: on the ground, on each other, and on our lot and house. At night it is the moon's; under cloud it is as faint as our own house's. The painted shadows of v45 phase E are gone.
2. Our own house's shadow stays what it is: its own map, its own size and fit, drawn when it was. A spot lies in the darker of the two shadows, so nothing is darkened twice.
3. The street's shadow is drawn again only when the street or the sun changes, whatever is done to the house; and ours is not drawn again for the street.
4. In Walk the sunbeams indoors stop where a neighbour shades the room.
5. Classic keeps its one shadow for everything, and Plan and Elevation draw Classic.
6. The street's shadow map is 4096 a side, 2048 on a device used by touch alone, and the same without a street.

### The houses (phase 2)

7. A house stands in its lot's own frame: x across the frontage from its middle, z 0 on the lot's front edge and falling towards the back, y 0 on the ground. It is made from its kind, its lot's width and depth, its seed, what is beside it, and the house before it in the row. The same five give the same house.
8. Two houses side by side never have the same front or the same wall colour, nor have the two that stand either side of our lot, or of a crossing road, in one row.
9. Windows and doors are set back in real openings, with a frame, bars and a sill; behind some a blind hangs part of the way down.
10. Each part of a house has a paint's name. Clay gives the paints near tones of clay, five for the walls; Colour lets two quiet tones in. The switch changes the colours and no shape.
11. Bounced light meets a plain hull, the walls and roofs without their openings and trims, which is never drawn. A house is at most 4000 triangles as drawn (5000 in the village, with its walls and fences) and 60 as hull; a test reports the largest.
12. At night windows are lit a room at a time.
13. Nothing of a house or its garden reaches outside its lot.

### The packed row (phase 2)

14. The houses stand shoulder to shoulder, 4.4 to 6.6 m wide and up to 11 m deep, and fill their run from end to end, so no gap is left and the last one ends at our lot (1 cm inside its own, so its wall never lies in one plane with ours). A run of 8 to 8.8 m holds two houses of half its width each; a shorter one stays grass.
15. Five fronts: step, neck, bell and spout gables, and a cornice under a steep roof with dormers; two or three storeys over a plinth, the door at one end of the front, up to six steps.
16. An end wall beside a road has windows. One against our lot, another house or the end of the map is plain.
17. The back has a door and windows on every floor, and some houses a low room behind them. The gardens are walled, with a small tree or shrubs; the wall stands beside our lot too, 1 cm inside its own.
18. No driveways: a paved strip 1.25 m deep runs along the fronts, with the steps and here and there a planted tub on it.
19. Trees stand on the sidewalk about every 17 m on both sides, clear of the lamps, of crossing roads and of our own lot's front.

### The tight street (phase 3), Japanese

22. Small detached houses almost touching, on lots 7 to 9.2 m wide that fill their run from end to end. Where a run cannot be cut so, its lots are 6.1 m or more; a run under 12.4 m is one lot, and one wider than 9.2 m has a paved parking place at least 2.6 m wide beside the house. A house's walls stand 55 to 75 cm inside its share of the lot. At the sides its eaves reach out 42 cm at most, gutters 9 cm more and an air conditioner 31 cm, so nothing reaches the lot's side.
23. Five kinds, each either way round: two storeys with a balcony under a gable roof; three storeys with a flat roof and an open bay for the car below (on 7 m or more); a low front room with the house behind it under one slope; the older kind with a hipped roof and a tiled skirt between its floors; three narrow storeys, gable to the street, with a balcony on each upper floor. A storey is 2.75 m, a house up to 10.5 m deep. A house is never of the kind of either of the two before it in its run.
24. The kinds with a bay and with three narrow storeys stand 0.85 to 1.2 m back from the street, the ground before them paved; the others 1.6 to 2.6 m behind a block wall 0.7 to 1.1 m high that is open at the door, on some with a shrub behind it, the first 0.7 m and the way to the door paved. Pots stand by some doors.
25. The side walls have small windows, facing our lot too, and an air conditioner. A block wall runs along the lot's sides and back, 1 cm inside its own lot beside ours; behind the house is a garden with a small tree, shrubs or both, on some a shed. On a lot under 13 m deep the house stands as near the street as its kind may and gives up depth, never less than 1 m of ground behind it; tree, shed and shrubs are left out where they have no room.
26. Wire poles 9.4 m high stand along the far side of every road, about every 21 m, each where two lots meet; where two roads' lines cross one pole serves both. The lamps hang on them, as high and as bright as the other streets', and there are no other lamps and no trees on the sidewalks. No pole stands on our side of a road.
27. The wires hang over the sidewalk, never over a lot, at least half a metre from every house, the end houses of a crossing road's row too, and clear of every pole, arm and transformer. They cast no shadow (they are thinner than a point of the shadow's map); their poles do. However far off, a wire is a line at least a pixel wide.

### The suburb (phase 4), American

28. Lots 16 to 26 m wide that fill their run from end to end, most of them 17.5 to 21 m. A run too short for two is one wide lot; one between 26 and 32 m is two of 13 to 16 m. The narrowest is 8 m.
29. A house stands about a third of the lot's depth back from the street, 9 m at most and 2.5 m at least, its garage too, with 1.5 m of ground or more behind it and 0.95 m or more on each side (1.25 m on lots of 14 m or more). A shallow lot gives up lawn first, then depth of house.
30. Five kinds: colonial (two storeys, a window over a window, five or three across, a portico or boards round the door, a gable or a hipped roof); ranch (one long low storey, a wide picture window, stone along its foot, its garage coming forward under a gable of its own where the lot is deep enough for that, else in the long front itself); cape (one storey under a steep roof with two or three gabled dormers, on some a porch); craftsman (low and broad, wide eaves on brackets, a porch on tapered columns); farmhouse (two tall storeys, a porch across the whole front, on most a gable in the middle). The last two are nothing without their porch, so they need 4.8 m before them. A house is never of the kind of either of the two before it in its row.
31. A garage for two cars or for one stands at either end of the house, a step behind its front, on some colonials before it; on some deep lots behind a craftsman or a farmhouse, at the end of a longer drive. A house too narrow for one has none. The drive leads straight from its door to the street, as wide as the door; a way leads from the front door to the street or to the drive, and a mailbox stands where they meet the street. No drive or way lies on another.
32. All four sides are for looking at: windows in the side walls, none where the garage's roof stands before one; behind, a wide glass door with a deck where the garden is deep enough and steps where it is not. A chimney goes up the end wall away from the garage, standing out past the edge of the roof; on a ranch it sits on the ridge.
33. Lawns are open: no fence or hedge before a house. Low shrubs grow along the front; a tree or two stand on the lawn and taller ones behind, their crowns inside the lot, clear of the house and at most 0.4 m into each other; a crown may hang over a way, its trunk stands clear of it. Some back gardens have a board fence round them, 6 cm inside the lot.
34. No trees on the sidewalks. The lamps are the other streets', and none stands in the mouth of a drive or a way: it moves up to 5 m along the road, enough to pass a drive for two cars, but not to within 3 m of another lamp.

### The village lane (phase 5), countryside

35. Lots mostly 10 to 19 m wide that fill their run from end to end; a run too short for that is one lot of 8 m or more. The houses are narrow and long, 5.4 to 6.2 m from front to back, under steep roofs (44 to 50 degrees) with hardly any overhang. Everything stands square to the lane.
36. Five kinds, each either way round: cottage (its long side to the lane, low eaves, one to four dormers in the roof, on some a lower part at one end); gable (its end to the lane, two storeys, the door in its side, on some a lower part behind); wing (a long house with a steep gable coming forward at one end); pair (two homes under one roof, two doors, a chimney between them; on lots of 12.4 m or more); farm (a house and a barn; on lots at least 13 m wide and 18 m deep). The first three fit every lot. A house is never of the kind of either of the two before it in its row.
37. A house stands 1.2 to 4.6 m back from the lane; two gable houses in five stand right on it, 0.15 m from the sidewalk. At least 1.2 m of ground is behind it, and at the sides at least 0.35 m, 1.75 m where the way to a side door goes.
38. Windows are small and well apart, those below no narrower than those above. An end wall with a chimney has none, or a few off its middle, where the flue goes up; only a gable to the lane has one small window at the top of it. The side of a farmhouse towards a barn beside it is blank. Chimneys are tall and stand on the ridge at its ends, 0.46 m in from the end wall. A door to the lane has a flat stone hood, a small roof, or a stone porch with a gable where there is room for one; none reaches the windows over it or the gable beside it. Every home has a door to the garden too, in the lower part where that stands behind. At night two homes under one roof share no room's light.
39. A barn stands beside the house with its gable to the lane, or behind it with its long side to the lane. It is stone, or boards on a stone foot, and nearly blank: tall double doors, narrow slits in the stone, a loft door in the gable to the lane. The drive leads straight from the lane to those doors.
40. Along the lane runs a dry stone wall 0.95 m high (three lots in five) or a clipped hedge 1.1 m high, grown as the house's own hedges are and from lot to lot in one, with no gap of half a metre or more left in it, open where a way or a drive goes in and where a house stands on the lane. Some ways have a wooden gate, standing open, hung where the wall or the hedge ends, and some drives a field gate. On a side beside a crossing road a post-and-rail fence goes on to the back. Between gardens there is nothing, but for the fence round an orchard.
41. Behind some houses is an orchard: four to nine small fruit trees in rows, fenced, with a gap to go in. Others have a tall tree or two, and in front there are low shrubs and here and there a small tree. Crowns keep to the lot and clear of the house, and trunks clear of the ways.
42. No trees on the sidewalks. The lamps are the other streets', and none stands before a drive or a gate.

### The Site card and the save (last phase)

20. With a street, "Street style" shows Suburb, Dutch row, Japanese street and Village lane; a press is one "Street style" undo step. "Neighbours" shows Colour and Clay, a setting of this browser and never of the house. Everyone starts in Clay, whatever they had chosen among v45's colours (it is kept under a key of its own, `house-builder:street-clay`); Colour gives the two quiet tones. The poles of the lamps are painted with the houses.
21. Save v34 keeps the kind of street, the suburb as no style. Of a file from v27 to v33 a Japanese street stays one, Nordic becomes the village lane, and every other style, Mixed and none among them, the suburb; a street older than that, or of a style not known, is a suburb, never refused. The rest of the house reads as it did. A new street starts as the suburb.

### Not in v53

More countries; any change to the road or the sidewalk; rooms inside the neighbours' houses.

Right when: the user says the streets look like the pictures they approved; our own house's shadow is as it was; the 40-room house with its garden and two full streets stays within 33.3 ms a frame at 2560 x 1440 with Bounced light on, in Walk and while the time is dragged too; no edit of the house draws the street's shadow again or builds the street again; every older house opens; Classic, New and both renderers; the usual checks pass.

## v52: Grown plants (the user's answers, 2026-12-23; DECISIONS "v52 round 1")

Every plant is grown: a trunk, limbs and twigs from a seed, then the leaves on them. It takes the place of v19's blobs for the garden's plants and for the street's.

### Growing (phase 1)

1. A plant comes from three things alone: its shape, its seed and its size. The same three give the same plant in every session and on every machine: the same limbs and leaves exactly, their drawn corners to within a rounding. Growing is plain arithmetic with no three.js in it.
2. The shapes. Tree and small tree: Broad, Spreading, Column, Many stems, Conifer, Palm. Shrub and planter: Loose, Flowering, Clipped, Grass. A hedge has only its own. A plant that says nothing is Broad (tree), Many stems (small tree), Loose (shrub, planter).
3. A plant fills its box: nothing of it lies outside its width, depth and height, it reaches the top, and it reaches the sides on at least one side each way. Its trunk's foot stands at the box's centre, on the ground.
4. Another size is the same plant: the same limbs, stretched, with leaves of true shape on them (no leaf longer or narrower for it). A hedge gets more leaves, not larger ones, as it grows.
5. The colours are fixed: muted greens, paler outside and at the top, darker within and below, each leaf a little its own; bark, and a planter's clay box, as muted. They follow neither the finishes nor Clay.
6. Three weights of the same plant: full (every leaf with its outline), for the garden on a computer; half (about half the leaves, larger, plainer), for the street, and for the garden on a device used by touch alone; light (a quarter, larger still), for the street there. A planter with three or more plants in it has them in half. A plant keeps its weight wherever the camera is, so nothing is grown while it moves.

### In the house (phase 2)

7. A plant's seed is its own `seed` if it has one, else it is read from its id. So a plant placed, pasted or duplicated has a shape of its own and nothing is stored for it; an old house's plants have theirs the first time it is opened, and the same ones every time after. A plant cut and pasted, or brought from another house, stays the plant it was: only one more of a kind the house still has as many of as when it was copied grows anew. A repeat's copies take turns through eight shapes.
8. The card has a Shape row with the shapes (none for a hedge) and New shape after them, one commit each. New shape stores a new seed. Another Shape gives the plant that shape's own width and depth at the height it has, within its limits; its place, turn and height stay.
9. The furniture tool shows the same Shape row while a plant is picked and keeps the choice for the next ones. The ghost is the very plant a click places; the next one is another.
10. Hedge is a new Outdoor kind, 2 x 0.6 x 1.2 m, up to 3 m high, drawn clipped. The Site card's quick picks have it too.
11. Save v33: `shape` (absent when it is the kind's first) and `seed` (absent unless New shape was pressed, the plant was cut and pasted, or it was a repeat's copy broken apart: each must stay the plant it was under a new id). An unknown shape or a bad seed is dropped, never refused. Every older house reads as it did, each plant in its place at its size.

### In the world (phase 3)

12. The walker is stopped by the trunk or stems as drawn, up to where the crown starts or 1.9 m, not by the crown; by a shrub's, hedge's or planter's body as before.
13. A plant is picked by a simple hull of its trunk and crown, so a click anywhere in the crown takes it, and one under the crown beside the trunk falls through as before.
14. The probes of bounced light leave plants out, as they do the street's trees: a probe inside a closed crown sees no light and would blacken the leaves about it. Planting or moving one never resets them, and they do not spread out to reach one: they stand round the house as if the garden were bare. Reflections in glass meet that same hull, never the leaves. The hull is never seen, casts nothing and is measured by nothing.
15. The leaves cast and take the sun's own shadows.

### The street (phase 4)

16. The street's garden trees are grown too, in the half weight, their places as v45 has them (since v53 as each lot's house has them). A tree's place chooses its shape, which of eight plants of that shape it is, and which of four ways it is turned, so the same street is the same every time and no tree reaches past the square it was given. They are grown once and kept while the page is open. Each is drawn on its own, so one behind the camera costs nothing.

### Not in v52

Swaying in the wind; seasons; flower beds, climbers and fruit; plants on slopes; a lawn of blades; any change to the neighbour houses, the road or the lots (v53).

Right when: six trees placed in a row all differ and are the same six after the house is opened again; no resize squashes a leaf and nothing sticks out of a plant's box; Walk stops at the trunk seen; a click on a crown or a trunk selects the plant; every old house opens with its plants in their places; a full garden and a street stay within 33.3 ms a frame on the 40-room house at 2560 x 1440 with Bounced light on; an edit of a wall beside a full garden is as quick as today; all of it in Classic and New and in both renderers; the usual checks pass.

## v55: The stair, end to end (the user's answers, 2026-12-27; DECISIONS "v55 round 1")

The stair and the railing are finished parts: placed without filling anything in, shaped by arrows on the stair, chosen from pictures. They are the first parts built the way the whole game will work.

### The stair's shape (groundwork)

1. A stair keeps its landings in order from its foot, `bends`. Each has the steps (risers) of the flight before it, at least 2; the way the stair turns there, left or right seen climbing; `half` when it turns right round and comes back beside the flight before (absent: a quarter turn); `close` when nothing lies between those two flights, as in a U before v55 (absent: 0.10 m, STAIR_WELL). The steps left over are the last flight's, at least 2. There is no limit on the landings but the steps.
2. A stair with `bends`, even an empty list, takes its shape from them; `kind`, `turn` and `split` are then the spiral's alone. A spiral keeps the `bends` it had, unused, so going back from the spiral brings them back. A stair without `bends` is what its `kind` says, to the last number, as before v55. The first change of an old L or U's shape writes it as `bends` (a U with `close`) and takes its kind, turn and split away.
3. A quarter landing is a square as wide as the stair. A half landing is as deep as the stair is wide and as wide as both flights and what lies between them.
4. When the climb or the going changes the number of steps, every landing keeps its own and the last flight takes the difference. If that leaves the last flight under 2, the stair is still drawn: the flights below it give up steps, the uppermost first, none going under 2; where even that is not enough the uppermost landings are left out. Such a stair does not fit (rule 7).
5. **One outline.** What a stair covers and the hole it cuts upstairs are one ring: the outer edge of its flights and landings, with any floor closed in by them, and any strip of floor between two parts of it that is under 0.6 m wide along the climb or across it, taken in, until no such strip is left. So no island of floor is left hanging and no strip too narrow to stand on. A stair without `bends` has exactly the outline it had.
6. The arrival edge is the front edge of the last flight's last step up, as before.
7. **What does not fit.** A stair of two landings or more is refused, besides what refused a stair before, when one part passes over another with under 2 m between the lower one's walking surface and the upper one's underside ("No room to walk under it"); when a part of it, or its own hole (rule 5), lies within 0.6 m in front of its own head ("It ends against itself") or, lower than 2 m, in front of its own foot ("It blocks its own first step"). A stair of any number of landings is refused when its landings ask for more steps than it has ("Too few steps for its landings"). A straight wall over a stair does not stop it where its underside, or the top of a door in it as wide as the stair, is at least 1.8 m over the highest step under the wall or within 0.5 m of it, and over the floor one arrives on where the stair's head is within 0.5 m of the wall; where only that height is missing and nothing touches, the reason is "No room to walk under the wall". A wall of the storey above that stands on its floor stops the stair wherever its hole would take that floor away, as before.
8. Counted at 1 m wide, 3.2 m high and 18 steps, the first turn to the right: every one of 30 shapes with one landing fits; with two 540 of 728 shapes, in 8 of 8 orders of turns; with three 28 of 32 orders; with four 88 of 128. A test holds these numbers.
9. **The head stays.** Bending, moving a landing, swinging and widening at the last flight keep the middle of the head's edge and the way it faces; the foot is worked out from them, to a millionth of a metre, and is seated anew on a platform under it. Widening at the first flight keeps that flight's other side, as before. A change of the storey's height or of the climb keeps the foot, as before.
10. Mirrored, a stair turns the other way at every landing.

### The handrail by itself (groundwork)

11. `handrail` may also be "auto". Then a handrail runs along every open side of the stair, landings included. A step's side is closed when a wall stands within 0.15 m of it and rises at least 0.9 m over that step, on a flight of two steps as on a long one; a wall that only ends there, with 0.3 m or less of it along the line of that side, past the flight's ends too, closes nothing; a side of a flight or of a landing is closed when at most 0.3 m of its length is open. A flight closed on both sides has one handrail all the same, on the right going up. Where the side turns from open to closed the handrail ends with a post.
12. None, left, right and both are choices by hand and stay as chosen. Their handrails run where they ran before v55, carried on round every landing.
13. Walk is stopped by the handrails drawn, whichever way they were chosen, and by nothing where none is drawn: under a flight that passes over another the walker has the headroom of rule 7, on the way up and on the way down.

### The styles

14. Four finished styles, for a stair's steps, its handrails, the railing round its hole, a railing on its own and the railing round a drawn opening: White classic, Steel and wood, Glass, Plaster. A part without a style is Plain: drawn as before v55, to the last number, but for a stair where it turns (changed 2026-12-28, after the user tried it). There its handrails meet in one post on the landing, also where two flights lie side by side, and are cut upright inside it, a level rail runs round the outside, its side rails are as deep as the landing and end against it, and the landing has an edge like them on every side no flight comes to. Where such a stair may stand, and where Walk stops at it, stay as they were. The spiral is always Plain.
15. A style has two colours: the wood (steps, landing tops, handrails) and the frame (everything else but glass). A stair keeps its wood in `finish` and its frame in `frame`; a railing its frame in `finish` and its wood in `rail`; a drawn opening likewise in `railingFinish` and `railingRail`. All are as drawn. `picked` says which of them a hand chose: on a change of style a colour not picked becomes the new style's own, a picked one stays. A Plain part's colour counts as picked when it is not the one new parts get. It also carries a second colour a hand picked, for the next style: nothing draws it there, shows a swatch for it or counts its texture.
16. A stair's change of style changes the railing round its hole with it, never a railing placed by hand. A railing's style sets its `kind` to the nearest (White classic and Steel and wood bars, Glass glass, Plaster solid), so its height and what it stops stay as that kind's.
17. **White classic:** wooden steps 35 mm thick with a rounded front edge that stands out 25 mm; white risers; white closed sides cut to the steps; two white square bars to each step (gaps under 0.10 m); a rounded wooden handrail 60 x 50 mm, its top 0.90 m over the steps' front edges; a white post 90 mm square with a foot, a cap and a low point wherever handrails start, end or turn. **Steel and wood:** wooden steps 50 mm thick, open behind; dark steel plates 12 mm thick at the sides; round steel bars 14 mm thick, 105 mm apart; a wooden handrail 45 x 45 mm on a flat bar; slim steel posts 40 mm square. **Glass:** the steps, risers and sides of the classic one; panes 12 mm thick held by round steel clamps, no posts; a wooden handrail 50 x 40 mm on the glass's edge. **Plaster:** wooden steps, plastered sides and risers; a plastered wall 0.10 m thick instead of bars, with a wooden top 130 x 35 mm.
18. Everything of a style lies inside the stair's own width. What stands at a stair's side takes at most what leaves the walker 0.51 m between both sides: posts, bars, rails and plaster get slimmer on a stair under about 0.7 m, and at 0.6 m none takes over 45 mm.
19. Where handrail, landing railing and the railing upstairs meet, they meet in one post (Glass: pane to pane; Plaster: wall to wall), none twice in one place. A rail that ends at a wall is fixed to it with a plate (Plaster runs on to it), but only where all of the plate lies on wall: at a doorway or a window, glass too, it ends free, with its post, as with no wall there. No gap a ball of 0.10 m passes through in White classic and Steel and wood, but the small triangle under the lowest bar at a step.
20. A gap, a floating end or a part inside another counts as unfinished: this is what the user asked for ("stairs still looked unfinished, same as railings").

### Placing and the arrows

21. With the Stair tool a whole stair stands under the pointer, just as a click would leave it: the style, width and shape used last (first of all: White classic, 1 m wide, straight), its handrails and its railing upstairs by themselves. It climbs along the nearest wall within 1.5 m, towards the side with more room; with none near, the way the last one did. R turns it a quarter, and from then on it keeps that way until the tool is left. A stair or a railing that hangs on the pointer as a copy, or goes along as part of a group, is drawn the same way: itself, just as the click would leave it there (its handrails and where it meets walls among them), see-through with the light line round it, red where it cannot stand; a screen as its face alone. A copy takes the place of a tool in the hand.
22. Press where it starts and drag the way it climbs: past the click's slop the drag picks one of the four ways; letting go places the stair. A press without a drag places it as it was shown. Esc while pressed gives it up.
23. After one stair the hand is empty: the tool is Select and the stair is selected. With Shift held the tool stays, and the stairs placed so are selected together when it is left.
24. A stair that cannot stand there is red, with the reason in one sentence beside the pointer. Letting go then places nothing and the tool stays.
25. A selected stair shows its arrows on whichever storey it stands, as long as the stair itself is seen.
26. **Bend:** a cube with two bent arrows over the middle of every flight of 4 steps or more. Pull it sideways: from 0.35 m on, the flight gets a quarter landing in its middle, from 1.3 m on a half one; back under 0.35 m it is as it was. The stair's foot goes to the side pulled to. Where the middle does not fit, the landing takes the nearest step at which it does; where none does, the last shape that fitted stays, and the sentence says why.
27. **Landing:** an arrow along the climb on every landing. Up, and steps go from the flight above to the one below; down, the other way. It stops at 2 steps on either side and wherever the stair no longer fits.
28. **Swing:** a curved arrow round the foot of a stair with a landing. The first flight takes the place nearest to the pointer among those that fit: to the left, to the right, back on either side, or straight on, which takes the first landing out and joins the two flights.
29. **Width:** an arrow on both sides of the first flight and, on a stair with landings, of the last one; a spiral has one at its outer edge. The other side of that flight stays; for the last flight the head stays (rule 9). 0.6 to 2 m in steps of 0.05.
30. **Climb:** an arrow at the last step, up and down in steps of 0.05 m, no higher than the floor above, a spiral's too. It catches the floor above and a platform under the head.
31. While an arrow is held the stair is drawn as it will be, its handrails, hole and railing upstairs with it, and a label by the pointer says what it is now ("Quarter turn · 9 + 9 steps", "1.20 m wide", "2.60 m high") or, when it stops, why. Letting go is one undo step; Esc puts it back. Shift makes the steps fine (0.01 m) where they are metres.
32. Arrows are as large on screen as the other arrows and are caught by an area at least 44 pixels across. Where two would stand closer than 40 pixels on screen, one is left out until the camera comes nearer: first climb goes, then width, bend, landing; swing last. The click that ends a pull on an arrow selects nothing else, also when Esc has put the arrow back before it.
33. Dragging a stair by its body works as before. A stair with landings catches on walls with the outer edges of its landings and of its last flight as well as with its first flight, so its landing goes into a corner. Its width changes for a gap only as before v55, beside the first flight.
34. A saved stair that no longer fits (its storey's height was changed, a wall was put through it) stays where it is, is drawn red, and says why when it is selected.
35. The tool remembers the style, width, shape and going of the last stair placed or changed, across visits. A handrail or a railing switched off by hand is not carried to the next stair.

### The bar and the strip

36. **The bar.** One selected stair, railing or opening in a floor has a bar beside it, and no card on the left: its name; a small picture of how it looks; turn left, turn right, duplicate, delete, hide and lock as icons; a stair's Handrail (By itself, None, Left, Right, Both); its colours; More. It stands wherever a card for one of the three stood: for something locked or hidden, a copy in a repeat, and parts that follow another together too ("Railing · 3"), with whatever the card could do there. The other parts, and more than one thing selected, keep their cards until v56.
37. The bar stands above the thing and clear of every arrow it shows; below it when there is no room above; just above the row of tools when there is room for neither, when the thing fills the view or is out of it, or when the window is under 1024 px wide. It goes along with the camera, and is out of sight while an arrow or the thing itself is dragged. With the strip open, the row of tools ends for it at the strip's top. In edit mode it stands there too, away from the turning ring, with "Edit mode · Tab to leave" in the line under it. A stair that is red says why in that line.
38. **The strip.** One line of pictures with their names under them, in the middle above the row of tools. The Stair and the Railing tool open it as "New stair" and "New railing", with the picture used last framed and in the hand. The small picture in the bar opens it as "Change this stair" (railing, opening), with the thing's own picture framed; pressed again it closes it. A strip that was closed comes back when its tool's button is pressed again, or its key (9, N). When "New stair" is open it becomes "Change this stair". The two tools have no card: one sentence after the strip's title says how to place, and going and width are those used last, changed on the stair. While the strip is open the Select tool's help card is left out.
39. A picture under "New ..." puts that in the hand, also when one has just been placed and the hand is empty; it never changes the one just placed. A picture under "Change this ..." changes the selected thing at once, in one undo step: its place, direction, shape, sizes and the colours picked by hand stay. The strip stays open to try another.
40. The strip closes when anything in the scene is touched with the hand empty, when something is selected other than what was just placed, on Esc, and by its own Close. With the tool in the hand, Esc gives up what is begun; with nothing begun it empties the hand.
41. **A stair's pictures:** White classic, Steel and wood, Glass, Plaster, Plain, Spiral. Any other picture on a spiral brings its flights and landings back. Where the spiral, or on a spiral its flights, cannot stand, the picture is grey and says why.
42. **A railing's pictures:** White classic, Steel and wood, Glass, Plaster; Plain bars, Plain glass, Plain solid; Picket, Slatted, Panel, Wire; Screen. An opening's: None, the four styles, Plain. A height the new kind does not reach is brought to the nearest it does.
43. The pictures are made by a script from the game's own parts, all of one kind from the same place in the same light, so they look like what one gets. They load when a strip first opens. A test fails when a picture is missing.
44. **Colours.** One round swatch for each colour the thing has: wood and frame in a style, one in Plain (a Plain stair's railing upstairs wears the stair's own). A swatch opens the finish picker beside it. A list or picker of the bar opens where it covers least of the thing and its arrows: over the bar, under it, or past one of its two ends; among places that cover equally little, the one nearest its button. It stays in the window and off the top bar, the storeys, the row of tools, the open strip and More, and from then on goes along with the bar. A colour given there or with the Paint tool counts as picked by hand (rule 15).
45. **More** opens a card where today's stands, one page, with what is not on the thing or in the bar. Stair: width, climb and step depth in numbers, its steps, the railing upstairs on or off, a spiral's turn, and today's warnings; Shape, Turn and "Landing after" of the other stairs are the arrows' and the pictures' now, old L and U stairs included. Railing: height in numbers, its glass, a screen's pattern, what it follows. All: Repeat, Save as part, Add to selection. Whatever a card could set before v55 can still be set. A line that comes or goes over a row leaves that row under the pointer, also where the card is full and scrolls.
46. **Every railing is clicked.** One of its own is selected itself; the one upstairs round a stair selects its stair; the one round a drawn opening selects that opening. A click within 6 px of a railing's drawn parts is on it (14 px for a finger), unless it hits something small behind it or the railing is locked. A handle (what is drawn over everything, or answers first) goes before it; no part of the house is one, neither furniture nor a repeat's copies nor a patterned wall.
47. A selected railing has an arrow for its height, above the ball that moves its longest run and clear of it, in steps of 0.05 m, 0.01 m with Shift. One whose height follows another's has none, and from straight above, as in Plan, it is left out. While the railing is dragged, its balls and the arrow go along with it.
48. **The Railing tool has no modes.** With no point set yet, an edge under the pointer (the edges and the distance of the Edge mode before v55) lights up whole, and a click lays the railing all along it, following it. Pressing and dragging draws one straight piece from the press to where it is let go, both ends caught as points are, on part of an edge too; a finger does the same. A click at a corner, where points catch corners, or away from every edge sets the first point of one drawn point by point, as before; with Ctrl held no edge lights up. What is drawn is read at the height it will stand at, that of its first point: a piece begun on an edge keeps to the edges at that height, its corners first. A press on which the house or the storey changes before it is let go lays nothing.
49. "Railing on free edges" on the other cards lays what the Railing tool used last; after a Screen, which is no railing, White classic. The tool remembers style, kind and height across visits, as the Stair tool does; the very first is White classic, 1 m high. (v57 rule 9: only the height is taken from a railing changed by hand; the look is the picture's.) A new opening's railing comes in the style used last, Plain where that was none of the four.
50. What a finger has no key for is in the strip: Turn with the Stair tool; Done, Back and Cancel while a railing is being drawn.
51. Esc closes one thing at a time: an open list or picker, More, the strip, and then it drops the selection.
52. Names and buttons in the bar and the strip are 16 px, nothing in them is under 14, every button is at least 40 px high. A strip wider than the window scrolls sideways and shows that there is more. All of it works with the keyboard alone.
53. The bar grows in from the thing's side and More, lists and pickers from their button's in 0.15 s, the strip rises 8 px in 0.16 s; all leave in 0.1 s. With less motion asked for they only fade. While the camera moves, the bar is moved and nothing of the page is drawn anew.

### Not in v55

The row and the strip for the other parts, their bars and the top bar; the "Railing on free edges" buttons stay in the floor, roof and storey cards and put down the style used last. A roof that moves up; soft light in rooms without a window; fusing. Flared steps; a new look for the spiral; a phone layout.

Right when: a new stair takes two actions, click and drag; one pull on the bend arrow gives a landing, a second another, and where it cannot go on it stops with a sentence; one picture changes steps, handrail and the railing upstairs together, and the user has seen the four styles in a room and says they look finished; every stair and railing of a saved house is drawn as before; Walk goes up and down every shape in every style, at the narrowest width too; the 40-room house with a bent stair of the heaviest style on each storey stays within 33.3 ms a frame at 2560 x 1440 with Bounced light on; the usual checks pass.

**Speed, as built (2026-12-28):** the 33.3 ms holds for a press on a stair or a railing in a browser that has run the game before, for the strip, and for all but a few frames of the rest. While the width arrow of a stair upstairs in Steel and wood is held, about 1 picture in 200 comes later (3 of 611, the longest 50 ms; before the speed work 15 of 278). Since Bounced light's rebuild keeps out of the pictures of a change (DECISIONS.md, "Late pictures after a change") it is 12 of 9,004 in a pull with short stops, against 57 of 9,050 before in the same sets, counted from the start of one frame to the next. After a pick of a style upstairs it is 5 of 753. The first Screen and the first press on a stair in a brand-new browser can take one frame of 55 to 80 and of up to 39 ms, once per browser. What fills those frames, and why nothing was dropped or put off for them, is in DECISIONS.md, "v55 what a change costs".

## v56: Repairs and limits (the user's answers, 2026-12-28; DECISIONS "Repairs and limits, round 1")

Why: the user built a whole house on the live version and wrote down what went wrong (ROADMAP section E). These are the faults and the limits that need no new screen, no fusing and no new way of making roofs. Built 2026-12-28.

Words: a slab's **edge** is its upright outside face and its underside; a **rim** is the upright face inside a hole in a slab; the **strip** is the foot of an upper wall, one slab thick, under the wall's own floor.

### Paint round slabs and holes (phases 1 and 2)

1. The strip wears its wall's own paint wherever it shows: each side the finish of that side (its lower band's, where it has one), the ends the ends' finish. A pattern or texture runs on through it without a jump. The brush on the strip paints that side of the wall, and a click on it is a click on the wall.
2. Each slab has an edge paint of its own: every room's slab and every drawn floor upstairs. What an edge wears, the first of these that is there: its own paint; the storey's; under a wall that stands on it, the paint of that wall's side (its lower band's, where it has one), each wall its own, a pattern running on without a jump, as the strip does; else what it wore before (the ceiling below for a room, white for a drawn floor). So a coloured house shows no pale band round the upper floor any more, in saved houses too (the user: "Yes, everywhere", 2026-12-28). The underside wears the edge's own paint, the storey's, or what it wore before, never a wall's.
3. Each hole has a rim paint of its own: a drawn opening, a stair's opening, and the hole a cut shape makes. One with none wears the edge of the slab it is in, as today.
4. The brush on an edge or a rim paints that one and nothing else, and on an edge that wears its wall's paint it paints that side of the wall; picking a finish up from it gives what it shows. On the side or the underside of a glass slab it finds nothing, as on anything that takes no paint. The storey card's Slab edge still paints the whole storey: every edge and rim on it, those with a paint of their own too, in one undo step.
5. The paints are copied, pasted, repeated, mirrored and saved with the part they belong to (save v36). A saved house opens with every edge and rim as it was.

### What stands in front of glass, and where a floor's corner lands (phase 1)

6. Inside a window, door or bare hole that goes on through more than one storey, nothing of another wall or of a slab stands within the body of the wall that carries it: neither the corner pieces of walls that join it nor the edge of a slab. A wall that meets it from the side ends at its face. Except along the stretches with a floor on both sides (`heldAt`): there the wall is to the floors as any other, the room's floor runs on under the opening to the wall's far face and the floor outside meets it there, two rooms meet on the wall's line, and the ceilings below go to the wall's line, so that no slit beside the glass shows the storey below. A floor is a room's, one drawn flat on the storey, or a flat roof of the storey below as high as it; not a platform, which has nothing under it, and not where a void or a stair's hole lies.
7. Near a corner that two walls make, a point lands on the corner of their faces, as drawn, or on the point where the walls meet, and nowhere else: not where a face crosses a guide, nor at the end of a face that runs on past the built corner.

### The grid (phase 3)

8. While the grid is on, no floor hides it: it lies on the ground, on the rooms' floors, on drawn floors, on platforms and in sunken floors, on each at that floor's own height, on whichever storey is in view. Where there is no floor (the grass, an empty new storey, over an opening in a storey's floor) it runs on across the whole lot at the storey's height, as today; over a hole in a platform it runs on at the platform's, since the platform would hide it any lower. Walls, furniture, stairs and everything else that stands on a floor stand in front of it.
9. Its lines read on light and on dark floors alike, quietly. The G key, its button and view mode hide it as today; Walk and Elevation show it no more than they do now.
10. It is worked out anew only when a floor, the lot or the grid's size changes.

### Alt: nothing snaps (phase 4)

11. While Alt is held, what is placed or dragged goes where the pointer is, to the centimetre: no catch on any part, no grid, no 45° line. That holds for the points of walls, rooms, floors, roofs, openings in floors, railings, columns and shapes; a stair's foot and its fit between walls; furniture against walls and into corners; a door or window along its wall and at a corner; the bend of a wall or an edge; and the Measure tool.
12. For what moves or turns by steps (a selection, a part, the arrows of sizes) Alt is the fine step Shift gives today. Shift keeps its other meanings, and both together are allowed.
13. Limits are no snapping and stay: the lot's edge, smallest and largest sizes, what may not stand in what, quarter turns for stairs and square columns.
14. No mark of a catch shows while Alt is held. Pressing or letting go of it takes effect at once, also with the mouse still. An outline is closed by a click on its first point; with Alt held only within 8 px of it.
15. In Paint Alt goes on picking a finish up. Ctrl goes on stopping the catch on other parts alone. Alt never opens the browser's menu, leaving the window with Alt held does not leave it stuck, and with Alt held the camera's keys still move the camera and the arrow keys never leave the page.
16. Where the game tells of Ctrl or of snapping, it tells of Alt too.

### The limits (phase 5)

17. The lowest roof pitch, the longest overhang and the tallest door are each as far as they still come out right in every kind of roof or door, on straight and turned outlines, against taller walls, with walls that rise to the roof, beams, ceilings and dormers. The user sees them in pictures and says yes before the numbers are fixed. Fixed on 2026-12-28 (the user, having seen the pictures: "Yes to all"): **a roof's pitch from 5° (15° before), an overhang to 2 m (1 m), a door to 4 m (2.6 m)**, never higher than its wall. The mansard's overhang keeps its own limit, 0.1 m.
18. Handles, sliders, typed sizes and the save take the new limits everywhere alike. What a new roof or door starts with stays as it is: 35°, 0.3 m, and a window or a hole made a door gets 2.6 m at most. A door whose leaves change keeps its height.

### Not in v56

Roofs that flicker where they meet (fusing); paint on one side or all sides of a wall at once (the new screen); the pointed end of a low flat roof at a slantwise wall (roofs); a button for Alt on a touch screen; other new doors.

Right when: one rim painted leaves the others alone; no floor hides the grid; with Alt held nothing placed or dragged snaps; the user has seen the new limits in pictures and says they look right; a saved house looks as before but for the strip, what stood before the glass, and the pale band under its upper walls (rule 2); typecheck, lint, tests and build pass and a reviewer has tried to break each phase; the 40-room house stays under 33.3 ms at 2560x1440 with Bounced light on.

## v57: The new screen (the user's answers, 2026-12-26 to 2026-12-29; DECISIONS "v55 round 1", "v57 the new screen" rounds 1 and 2, "v37 controls at the object" as changed by them)

Why: "How to build things in our game is still overwhelming like everything is nested and still not giving me the eas of building like sims 4 or bloxburg." A selected window showed 94 controls on the left in small type. From here on one picks from pictures, places without a form, and changes a thing on the thing itself.

Three parts, each tried by the user and put live by itself: **1 the screen** (below), **2 building** (the empty hand, things on any storey in sight, the storey above, roofs that move up, soft light), **3 paint**. This is part 1. The rules of v55 for the bar, the strip and the arrows (SPEC v55 36 to 53) hold for every part of the house now; where a rule here says otherwise, it goes before.

Words: a **part** is a name in the row; what is **in the hand** is what the next click places; a **reach** is what one click takes (one room, the whole house). A **setting** is anything a card, a button or a list could change in v56.

### The row

1. One row of words at the bottom in the middle, no icons: Room, Wall, Door, Window, Floor, Roof, Stair, Railing, Column, Furniture, Paint, Garden, Shape; Saved after them while this browser has a saved part. It is there where the row of tools is today. Select, Measure and Site are not in it.
2. A press on a name puts that part in the hand as it was used last and opens its strip. The name is lit while its part is in the hand. Pressed again after the strip was closed it brings the strip back.
3. The keys: 1 and Esc empty the hand; 2 Wall, 3 Room, 4 Door and pressed again Window and Door in turn, 5 Floor, 6 Roof, 7 Paint, 8 Column, 9 Stair, 0 Shape, N Railing, F Furniture, O Garden, M Measure. A name's key stands in its tooltip.
4. A name is not a tool: Door and Window share one, and Garden's things are laid by those of floors, railings and furniture. The name that was pressed stays lit and its own strip stays, whichever tool draws.
5. With an empty hand the mouse selects. No card says so. What goes on without anything to see it by has a line in the strip's place: "Edit mode · Tab to leave" while Edit mode is on and no bar says it, and "Click to place" with Cancel while copies or a saved part wait to be placed.

### The strip

6. Every part has the strip of SPEC v55 38 to 43, 50 and 52, but for Room, which has one picture and so no strip. Where a part or Measure has none, a line in the strip's place says how to use it only when there is something to say: Measure "Click two points to measure between them"; Room as in rule 38.
7. The head of a strip holds its title ("New window", "Change this window"), one sentence on how to place, and only where the part has them: names to jump to (rule 10), the reach (rule 11), the few things that must be chosen before (rule 12), the finger's buttons (SPEC v55 50), Close.
8. **The pictures:**

| Part | Pictures |
|---|---|
| Wall | Wall; Low wall, 1 m high (the wall's own `low`); Curve, which carries on from a wall's free end |
| Door | Door 0.9 x 2.1; Double 1.6 x 2.1; Glass door 0.9 x 2.1, swinging (rules 48 to 55); Glass 1.8 x 2.1, sliding; Arch 1.0 x 2.3; Open doorway 1.0 x 2.1 |
| Window | Small 0.8 x 0.8, 1.2 up; Tall 0.8 x 1.6, 0.6 up; Wide 1.8 x 1.3, 0.9 up, three panes by two; Round 0.8 across, 1.2 up; Arch 1.0 x 1.5, 0.7 up; Glass wall, as today up to the wall's top |
| Floor | the six indoor finishes and glass; Opening, round; Opening, by corners |
| Roof | Gable, Hip, Flat, Shed, Mansard, Butterfly, Cone |
| Stair, Railing | as they are |
| Column | Square, Round |
| Furniture | every piece but the plants, by room |
| Paint | every finish, by what takes it |
| Garden | the five grounds; the four fences; every plant in each of its shapes; the four streets |
| Shape | Box, Cylinder, Wedge, Cone, Sphere, Niche, Shelf; Knife, rectangle; Knife, circle; Knife, by corners |
| Saved | every saved part, seen from above, drawn from its own data; the framed one can be deleted |

   A door or window in the hand is shown as the thing itself where it would go: its outline, frame, panes and leaf, standing a little out of the wall, red where it may not go. At the one just placed nothing shows until the pointer has left it, for a red one there reads as a refusal of what was done.

9. **A picture under "New ..."** is always the next piece, never the one just placed. It gives all that the table of rule 8 says of it, a window its panes too. Everything else is as used last for that part: how thick a wall, how wide a column, how steep a roof, which glass and frame. What is changed by hand on a thing counts as used for the next of its kind, but for what the picture gives. The last picture and these are kept in the browser. The very first are Wall, Door, Wide, oak, Gable, Square, Box; first sizes are today's.
   **A picture under "Change this ..."** changes, in one step to undo:

| Picture | Changes | Stays |
|---|---|---|
| Wall, Low wall | the height: the storey's, or 1 m | all else |
| Door, Double, Glass, Open doorway, Small, Tall, Wide, Glass wall | filling, straight shape, width, height, height above the floor, panes | the middle along the wall, which way it opens, frame, glass, depth, colours |
| Arch, Round | the shape; the size as near as the shape allows, as the Shape buttons did | all else |
| a floor finish | the top's finish, in its own colour | sides, height, points |
| a roof | the style, as the Style buttons did, for one that follows its rooms too | slopes and overhangs where the new style has them, colours |
| Square, Round (column) | the section | all else |
| a plant's shape | the shape, of the same plant | place, size |
| a street | the style of every side | the sides, the neighbours' colours, the wind |

   Where the thing cannot be that there, the picture is grey and says why: also on one half of a corner window whose other half is locked, for a picture is given to all of it. An arch that gets the picture it has already keeps its rise. Which picture a thing has is worked out from what it is, so that every thing in every saved house has one. Furniture and free shapes have no small picture: another piece is another thing.
10. **Names to jump to** stand in the head where a strip has groups: the rooms for Furniture; Ground, Fences, Plants, Street for Garden; Walls, Floors, Roofs, Trim, Stairs for Paint. They move the one line of pictures along, nothing opens. The one whose pictures are in view is lit. "Change this" of an opening in a wall shows the doors and the windows, its own first.
11. **What a click takes is read off the pointer**, and it lights up before the click. All on the storey in view:
    - Roof, over a closed room no roof covers yet: one roof over all the rooms that belong together there (one of the groups `wholeLevelRoofs` makes), following them, falling back to hip or flat with its message as now. Over a drawn floor no room holds: a roof over that floor.
    - Floor, in a closed room: the room's own floor gets the finish. Over a room of the storey below where this one has none: a floor that follows it (v49).
    - Railing, near an edge: all along it (SPEC v55 48).
    - Beside all of these, and wherever Ctrl is held, a click sets the first corner. For a floor and a roof a drag is a rectangle, wherever it begins. The two Opening pictures of Floor are drawn as today.
    What is less or more than that (one room's roof out of a group, every room's floor at once, a railing on every free edge) is chosen by small buttons in the head, the first one lit whenever the part is taken anew: Roof *Whole house, One room, By corners*; Floor *One room, Whole storey, By corners*; Railing *One edge, All round, By corners*. Agreed on 2026-12-29 (DECISIONS "v57 round 3").
12. **Chosen before placing**, in the head because it cannot be read off the pointer: which side of the drawn line a wall stands on (Middle, Left, Right); whether a shape Adds or Cuts; for Paint its colour, your own texture, "Colour only" and Pick, all that its card holds today; a door or window and a piece can be turned round before it is placed (R, and a button for a finger). Nothing else is asked before placing.
13. **Garden's street:** with a street in the hand the side of the lot under the pointer lights up; a click puts that street there, and the style is that of every side. A click on a side that has this very street takes it away. While Garden is in the hand the lot's edges carry two arrows with its width and depth.

### On the thing

14. **Every size with a handle shows its number beside it** while the thing is selected: 16 px on a small light label, "1.30 m", "15 cm", "35°". A click on it makes it a field: a number with or without its unit, comma or point, held to the limits the old card had; Enter keeps it, Esc puts it back, Tab goes to the next, also to one that was left out (rule 15). A press on a handle keeps what was typed too, and pulls on from there. A wall's thickness offers 10, 15, 20 and 30 cm under the field. A wall whose height is tied to a storey's top says so, "Upstairs top, 5.7 m", as the card did.
15. Labels stand on the outer side of their handle, clear of every handle, the bar, the strip and the page's other panels. Of two that would overlap the farther from the eye is left out until its handle is pointed at. An outline of more than four sides shows a side's number only then. While a handle is held only its own number shows. From straight above, where an upright arrow is a dot, its number stands beside the thing with its word before it, "Height 2.70 m". They move with the camera, and a held one counts, without the page being drawn anew: moved and written by the frame, as the bar is moved. None for what is locked or what another part decides.
16. **The handles:**

| Thing | Handles with their numbers |
|---|---|
| Wall | both ends (length), height, thickness, bend in the middle, stands at |
| Door, window | width at both sides, height, height above the floor, rise of an arch |
| Floor | each side, height |
| Opening in a floor | each side, or its diameter |
| Roof | each side, each overhang, every slope (shed, hip and butterfly too), height above the walls, a flat roof's thickness, a mansard's break |
| Dormer | place, width, front height |
| Stair, railing | as they are, with numbers |
| Column | width, height, stands at |
| Furniture, plants | width, depth, height, where that kind may change it |
| Shape | its sizes, lift |
| Whatever turns | its ring, with the angle |

17. **Edit mode has no button.** What only it showed is there on the selected thing: a wall's bend and ends, the turning ring. Floor, roof and drawn opening have "Points" in their bar, which shows the points as Edit mode does, lit while they show. A shape has no points: what Edit mode shows of it are the rings that lean it over, so its button says "Tilt"; the flat ring is there without it. Tab goes on doing both. In Elevation there is no turning ring: it is seen from its edge. Where handles come too close, the crowd rule of v55 (32) decides which wait.
18. **A dormer has a bar of its own:** a click on one of a selected roof takes it, Esc goes back to the roof, Delete removes it and not the roof. It is held beside the selection and is no new kind of selected thing: its roof stays the selected thing, and whatever else can be done with a selection is done with the roof.

### The bar and More

19. **Every kind has the bar**, with the six icons it can use, and no card on the left for anything. Nothing opens on the left by itself; More opens there, as in v55.

| Thing | Pictures | Also in the bar | More |
|---|---|---|---|
| Wall | Wall, Low wall | colour of the side one sees, and in its picker the other side; Up to roof, where there is one | lower band, ends, top, smooth curve, pattern of each side |
| Door | rule 10 | colours of door and frame | depth in the wall, leaf, glass or none, straight or arched top; a glass door what a window has |
| Window | rule 10 | colour of the frame | glass or none, thin or classic frame, panes across and down, glass pattern, tint, frosted, thickness, blocks and their joints, sliding, straight, arched or round, depth in the wall |
| Floor | the finishes, the grounds too | Points; colours of top and sides | smooth corners and how round, smooth blend, railing on free edges |
| Opening in a floor | its railing | Points; colour | what it has today |
| Roof | the seven | Points; colours of slopes and ends | ceiling, beams with their size and spacing, new dormer, high side, follow the room under it, smooth corners and blend, railing on free edges |
| Dormer | Gable, Shed | | slope, window, panes |
| Stair, railing | as they are | as they are | without the sizes that stand on the thing |
| Column | Square, Round | colour | |
| Furniture | | colour | |
| Plant | its shapes | | grow another |
| Shape | | Adds or cuts; Tilt; colour | detach, how it leans, the glass of a hole in a roof |
| Room | | its name, typed there; colours of floor and ceiling | |
| Repeat | | | direction, spacing, count, grid, edit original, break apart |
| Street | the four | Shuffle | neighbours in colour or clay, hex tiling, wind, the challenge's brief |

20. More holds for all of them what fits from: Repeat, Save as part, Add to selection, what it follows and its numbers, "Add along it" (floor, roof, columns, pattern) and what follows it. One page, a line for each setting, under 14 px nothing. A size that stands on the thing is not in it.
21. A wall's pattern: More's line opens the wide panel on the right (agreed 2026-12-16) with the patterns, their numbers and rules. A screen railing's opens the same.
22. A click on the street beside the lot, with an empty hand, brings its bar; anything selected or Esc takes it away. It is no selected thing either.
23. A room's bar has no turn and no duplicate; Delete puts its colours back, as today.

### Several at once

24. Two or more selected have one bar: "3 windows" when all are of one kind, else "5 things". The six icons, Mirror both ways, and Join or Break apart for shapes.
25. Of one kind they also have the pictures, the colours and More, for all of them in one step to undo. What differs between them shows as "Mixed" and stays so until it is changed.
26. The handles and numbers stand on the one selected last. Dragging one changes all by as much, each from its own size, and stops for all where the first can go no further. A typed number, a picture or a colour is given to each; those that cannot take it stay as they are, and one message says how many and why: by the one the number stands on where that is refused, else by the first. One that has no room only until the others have changed is asked again after them. Enter in a field gives all of them what stands there, also when nothing was typed; leaving it untyped gives nothing.

### The top, the storeys, the lot

27. The top bar, in words: Undo, Redo, Measure · Orbit, Plan, Elevation, Walk · Walls, Display, Projects, each of the last three opening one panel under it. Only the reference picture's own panel opens out of Display.
28. **Walls:** Walls up, Roofs off, Cutaway, Walls down. C goes round them.
29. **Display**, one panel in groups: what shows (grid and its sizes, snapping to objects, clearances, dimensions, reference picture, sun and wind; those only for Plan say so and are off elsewhere), light (mood, time, day, latitude, north, atmosphere, bounced light, traced glass), look (New or Classic, photo textures), blur, View mode, and the list of what is hidden or locked with its number. Every key of today goes on working.
30. **Projects:** the list as today, a new project, a new challenge, Export, Import, Clear the lot with its question.
31. The storeys at the top left: "+ Storey", then their names from the top down: Ground, Upstairs, Storey 3 and on. The lit one pressed opens its own small card, as today. Where a storey starts is in the card and the tooltip.
32. View mode, Walk and Elevation keep what they show, in the new words.

### How it reads

33. Names in the row and the top bar are 18 px in a window 1920 or wider and 16 px below; in the bar, strip, labels, panels and More 16 px, nothing under 14 px. Every button is at least 40 px high. From 1280 px wide the whole row and top bar fit without scrolling; under that they come closer together and then scroll sideways, showing that there is more.
34. Designed and tried with a mouse at 2560 x 1440. Everything also works with the keyboard alone and by finger; tablets are not tuned, phones get nothing new.
35. The colours, glass, rim and shadow are those of the bar of v55. Panels and strips come and go as in SPEC v55 53.

### Nothing is lost

36. Every setting of v56 can still be reached. The list of all of them was read off the running v56 on 2026-12-29 by pressing through every card (`src/features/bar/settingsOfV56.json`), not from the code and not by whoever takes the cards away. The views that first reading never opened (a window in a roof, joined shapes, a shape on a slope, a wall's lower band and louvres, followers, what waits to be placed, what is hidden or locked, the reference picture) were read out of v56 and its code the same day, and every word on its cards compared with the list. The cell editor is a screen of its own and stays as it is. A test goes through it: each with where it is now, changed there, and the house or view that comes of it the same as the old card's.
37. A saved house opens as before, pixel for pixel where nothing is selected, and is saved as before: no new field, the version stays 36.

### The empty lot

38. An empty lot, at the first start, in a new project and after Clear the lot, has Room in the hand and one line, "Drag on the grass to make your first room". It goes when something is built or Room is put down. The first press on Room there keeps it in the hand, for whoever wants to build presses that name first; the next press puts it down, as with any name.

### The sliding door and the handles (the user's yes to all three questions, 2026-12-30)

39. **What is a sliding door:** glass that stands on the floor, is not fixed, does not reach its wall's own top, is at least 1.8 m high (what one walks through) and 0.6 m wide and is not of glass blocks. (On a wall that goes up to the roof its own top counts too: a glass wall there ends at it, and stays one.) That is what `lookOf` calls `door:glass`, so what is called a sliding door is drawn as one; only where it turns a corner is it drawn as a corner window. An arch of glass goes by the same sizes: one that can slide is an Arch door by name and drawn as before. Everything else of glass is a window by name and drawn as in v56, to the last box: windows, glass walls to the ceiling, fixed glass, arches, corner windows, dormers, and glass blocks, which never slide, whatever their setting says. The grain of a wooden frame in a curved wall runs along each of its pieces, as in a straight one. What one can walk through does not change.
40. **Its panels:** as many as it has panes across, each with a frame of its own, 8 cm wide all round and narrower on a narrow panel. Panes down are bars in every panel. They stand on two tracks, one behind the other. One panel: it moves. Two: one moves, one stands still. Three, or any odd number: the two at the ends move. Four, or any even number: the two in the middle move and meet there. Where a moving panel meets a still one their upright sides lie one behind the other; two on the same track stand side by side.
41. **Which face the moving ones are on, and which of two moves,** goes by the same thing that says which face a door hangs on: R turns it round.
42. **The floor and the handle:** a flat sill 2.4 cm high instead of the 3 cm rail, clear of a drawn floor that comes in under the door, with a thin steel rail on it for each track, 3 cm in all. Each moving panel has an upright steel bar 32 cm long on both faces, its middle 1 m up, on the side it is pulled by: at the jamb, or in the middle where two meet.
43. **Every hinged door** has a brass lever on a long plate on both faces of each leaf, its axis 1 m up, pointing towards the hinges; smaller only on a door too small for it, and inside the curve of an arch. Its key hole is a small round boss. An open doorway has none. The grain of a wooden leaf runs up, however wide it is, under an arch and in a curved wall too.
44. **On a curved wall** panels, rails and handles follow the curve, as the frame does.
45. **The names:** the picture is "Sliding", the thing a "Sliding door". Picked for glass blocks, by the picture in the strip or in the hand, it comes in clear glass. The pictures of all doors are made anew.
46. **Before placing,** the preview has the panels and the handles too, on both faces, so that R is seen to put them on the other side. A door that looks the same turned round (two leaves, or panels that part in the middle) has them on the face it hangs on only.
47. **Saved houses** get both: rule 37 does not hold for doors. No new field, the version stays 36; sizes, places, colours and what one can walk through stay.

### The glass door that swings (the user's yes to all five questions, 2026-12-31)

48. **A picture of its own,** "Glass door", in Door's strip between Double and Sliding: 0.9 x 2.1 m, one leaf with one pane, white the first time. The thing is called a "Glass door". It keeps apart from Sliding in every list and name; Sliding stays as it is.
49. **How it is kept:** `Opening.glazing` can also be `'hinged'`. The save format goes to v37; a file of an older format that says so is refused, as it is today, and every older house opens as it was. Picked by the picture, the opening gets it; every other picture takes it away again; what is placed new with any other picture never has it. Glass blocks do not swing: picked for them, by the picture or by "Swinging" in More, the door comes in clear glass. A glass door given blocks is a fixed window, and a glass door again when its glass is clear again; where no glass door may stand by then (it was pulled up through a floor, or to a corner), or when Fixed was pressed meanwhile, it stays the fixed window it was. Of a corner window each half opens as the picture says for its own glass.
50. **What is drawn and named as one:** straight-topped glass so set that stands on the floor, is not of glass blocks, is at least 1.8 m high and 0.6 m wide and does not go past its wall's own top. Unlike a sliding one it may reach that top, as Door may. Everything else so set is a window by name and drawn as one, and is a glass door again when it comes back within those sizes. It never turns a corner, as Door does not: there the picture and the setting are grey and say why.
51. **Its leaves:** one up to 1.2 m of width, two of the same width over that, meeting in the middle. It hangs as Door and Double do: on the face `flip` says, the same gaps, no sill, handles on both faces, R turns it round, and in a mirror it does what Door does (it keeps `flip`, where a sliding door of one or two panels changes it).
52. **A leaf** is 4 cm thick, with a frame of its own round the glass, all in the frame's colour: the uprights and the top rail 10 cm wide and the bottom rail 20 cm; on a narrow or low leaf less, the uprights at most 18% of its width and the bottom rail at most 12% of its height. With the thin frame ("Frame" in More) all four are 4 cm, and the frame in the wall is 3 cm wide, as Sliding's is; with the classic one it is 5 cm, as Door's. The grain runs along each piece. Panes across and down are bars in each leaf, so two leaves of one pane have one each; no more are drawn or offered across than a window with that much glass has room for. The glass has the thickness that fits the leaf. Where two leaves meet, and beside each jamb, the gap is one dark line on both faces, never light seen through.
53. **Its handles:** the brass lever of rule 43 on each leaf, its plate in the middle of the upright and inside it, pointing to the hinges, its axis 1 m up. On the thin frame, too narrow for the plate, the steel bar of rule 42.
54. **More:** "Opens" has Sliding, Swinging, Fixed. Swinging is grey and says why wherever the glass, kept at its size, would not come out as a glass door of rule 50: at a corner, up through a floor, off the floor, too low, too narrow, arched. Changing it there keeps the size and the panes down; the panes across become one in each leaf on the way to Swinging, as many panels as Sliding has at that width in the picture's way on the way from Swinging to Sliding (one up to 1.2 m, two over it), and stay what they are on the way to Fixed. One change, one step back.
55. **All else as Door's:** one walks through it, furniture keeps its way clear, a stair's passage counts it, the outline in Plan and in the lists shows its swing, the lists of hidden and locked things call it a door, copies, repeats, Saved, several at once, curved walls (it bends as Door's leaf does), the preview, the shaders made ahead. Colours: Frame alone. Paint: its frame.

Not in it: a solid panel at the bottom, hinges to be seen, a door that stands open, the hinge side as a setting (all for the doors and windows version).

Right when: the user says it looks right from up close and from afar, in white, oak and black; every older house opens unchanged and is drawn unchanged, to the last box; all tests pass; a picture of the 40-room house takes no longer than before.

### What is in the hand on a first visit (part of the same yes, 2026-12-31)

56. **What is in the hand goes first.** A part taken while the house still loads, on a first visit, has its shaders made before the light's:
    - **Which:** of every part of the row, all that its framed picture, or the part itself where it has none, shows in the hand, also in red where it cannot be, and leaves behind, on the ground or on an upper storey, in the finish that the tool holds, with its texture from the catalog where it has one; Paint on every kind of surface that its finish goes on. After the first picture come the marks that the tools draw, in a turn of their own, and after those the pattern of the floor that comes with a room is drawn, its colours and its relief each after a picture of its own. It is one rule for all of them, and a test goes over every part and every picture. Of Saved the marks alone, as what is kept there can be anything; of a street too, as it shows itself once its own shaders are made. They are begun once the house has been drawn for a moment. All that one picture needs is made at once, as what comes in a second go comes too late for a click at once; the marks go a few at a time, so that a picture picked meanwhile waits for no more than those. Pictures that are not framed, and sorts that no picture lays, wait until Bounced light is on.
    - **Bounced light** that is being turned on lets them go first, 3 seconds at most, and marks what is in the hand only once its shaders with the probes are made too. A part put away holds nothing up. Where a change of the house has the light begin anew, the 3 seconds begin anew too.
    - **A compile that is lost:** one that has finished nothing for 8 seconds, of which only time with the page shown counts, holds up nothing that waits for it: the light comes on, and what is missing is made as it is drawn. If it comes back after all, it changes nothing. What any compile was given stays until then, and for the rest of the page if it never comes, as nobody can tell what the lost one still uses.
    - **What could not be made** does not keep the rest from being made. It is asked for once more, is never counted as made, and is then made as it is drawn. A shader with the probes is asked for once more only while the light still waits for the hand. A picture that cannot even be drawn is left out and said in the console: the house stays on the screen.
    - **What it costs:** on a second opening, when the browser has the shaders on its disk, Bounced light comes on up to about half a second later than without this rule if a part is taken at once. With nothing in the hand nothing waits. Nothing that is drawn looks different.

Right when: on a first visit, with the 40-room house in the New look at 2560 x 1440 and Bounced light on or off, no picture is held up by the shaders that this rule names, neither as the part waits under the pointer nor as it is placed a moment later (how early a click can come: DECISIONS; a roof's shadow has shaders of its own, which are not among them: DECISIONS); the light comes on no later than before on a first visit, nor on a second one with nothing in the hand.

### Not in part 1

The hand that empties by itself, things placed on another storey, the storey above, roofs that move up, soft light (part 2); Both sides, Whole room, Whole outside, a front in one click, patterns with the brush (part 3): until then Paint paints what it paints today. New furniture and windows, a glass door that swings and the other new doors, doors that open; a round room; a phone layout; fusing.

Right when: no card opens on the left by itself and rule 36's list is whole; the small house of the plan (a room, door, window, stair, second storey, room, roof, sofa) is built with the mouse in 17 presses and drags (counted on paper, two windows; today's best was 21); six windows made taller together take one drag; saved houses open unchanged; the 40-room house stays under 33.3 ms a frame at 2560 x 1440 in the New look with Bounced light on while a handle is dragged with several selected, a strip opens, a picture is pressed and the camera turns; typecheck, lint, tests and build pass and a reviewer has tried to break it; the user has tried it on their own PC and likes it.

## v57 part 2: Building, first half (the user's answers, 2026-12-26 to 2027-01-01; DECISIONS "v57 the new screen" rounds 1 and 2, "v57 part 2: building, round 1")

Tried by the user and put live by itself. The rules of v55 and of part 1 hold; where a rule here says otherwise, it goes before. The second half (the storey above see-through, roofs that move up, attic rooms) has rules of its own later.

### The hand that empties by itself

60. **One, then the hand is empty:** door, window, roof (whole house, one room or by corners), column, piece of furniture, garden plant, shape (with niche, shelf and knife), stair (SPEC v55 rule 23) and a saved part. After a knife cut the hand is empty too, and selected is what the cut selects today. The tool is Select, what was placed is selected with its bar and arrows, and the strip stays open: a picture in it puts the next one in the hand (SPEC v55 rule 39).
61. **What stays in the hand** until Esc, the key 1 or its lit name: Room, Wall, Railing, Floor with its openings, Paint, fences, grounds and streets.
62. **Shift places more.** With Shift held as it is placed, the tool, the picture and the turn stay, and all that were placed so are selected together when the hand empties, by whatever way. One placed without Shift ends the run and is selected with them.
63. **What cannot stand is not placed and stays in the hand,** and says why, as before. Esc with something begun gives that up; with nothing begun it empties the hand.
64. **A double click places one,** selects it and does nothing more: the second click is not one on the thing just placed.
65. **A finger** has no Shift: one, then empty. The strip's picture is one tap away.
66. **How it empties is one way for all,** not one in each tool. The stair waits one picture for it (`StairTool.tsx`), because a change of the tool draws the house anew; with rule 67 that reason goes. So rule 67 is built and timed first: the wait stays, for all, only if the hand emptying still holds a picture up for more than 33.3 ms without it. A tool taken meanwhile stays in either case.
67. **A change of the tool draws nothing of the house anew.** No wall, floor, opening, roof, column, railing, piece, shape or stair listens to which tool is in the hand: each reads it as the pointer meets it. What each tool can point at, pick, paint and measure stays exactly as it is, for every kind, on the storey in view and on others, hidden and locked ones too.

### Things go where you point

68. **Furniture, plants and columns stand on the floor under the pointer,** on any storey in sight: the storey in view and those under it. From the camera, the first floor that the pointer's line meets counts: a room's floor, a floor drawn by hand or a platform, each where it is drawn; not where a stair or an opening has cut it. Where it meets none, the lot's grass. A roof that is drawn hides what is under it: over one nothing is shown and a click places nothing. Walls and things in the way do not hide a floor, as before.
69. **The thing belongs to that storey:** its walls, corners and platforms are the ones it catches on, its height is that floor's, and the undo step, the lists and hiding know it as that storey's. The storey in view does not change.
70. **Its bar and arrows show wherever it stands,** also those of a thing of another storey that is clicked later. A drag along the floor keeps it on its own storey.
71. Rooms, walls, floors, stairs, railings, roofs and shapes stay on the storey in view, doors and windows on any wall in sight, as before.

### An opening over a floor drawn by hand

72. **An opening cuts a floor drawn by hand** that was there before it, in every way it cuts a room's floor: seen from above and below, for the light, for whoever walks, for the grid, and with its railing. So does an opening moved, bent or made larger over such a floor.
73. **A floor drawn over an opening stays whole there:** a glass floor or a lawn may lie across. As it is made, by hand, by a copy, a repeat or a paste, it keeps which openings of its storey it meets there, and nothing changes that list afterwards but the copying of a storey, whose floor covers the copied openings:
    - an opening it covers may be moved, bent or made larger: it stays covered;
    - an opening made later cuts it, beside those it covers;
    - pulled or moved over an opening that is not on its list, it is cut by that one;
    - an opening deleted and brought back by undo is covered as before.
74. **Every older house is drawn as it was** (save v38): in a file of an older version a floor drawn by hand covers every opening it meets as it is read. The reference house `optical-glass` lies on this, with a glass floor over its skylight: its fingerprint does not change.
75. As an opening is drawn, the floors it will cut show the hole before the click, or, where this costs a picture more than it may, at the click.

### Floors by corners

76. **A floor by corners over walls of the storey below:** where the outer and the inner corner of a joint down there are as near to the pointer as makes no difference (2 pixels on the screen), the outer one is taken, so that corners clicked on the walls' middle lines all catch the same side. Walls of the floor's own storey, roofs, openings and whoever points clearly at the inner corner: as before.

### Soft light

77. **By day no room is darker than a soft least,** with a window or without, with Bounced light on. In a room that no other light reaches it looks as the picture the user chose (C of three sketches): the room of the sketch in Walk at 14:45, its picture with Bounced light on and 0.4 of its picture with it off added up as light. The walls, the floor and the wardrobe of the built one are within a tenth of that. One amount for Walk and for the other views, set by that picture. True colours; no shadows of its own.
78. **Windows, lamps and the sun add to it,** softly: no edge or band shows where one takes over from the other, and no place in a room with a window is darker than it would be without one.
79. **Out of doors nothing changes,** in the sun, in the open shade and on the lawn. Under eaves, in a carport and in a court it may only close a difference to the rooms beside it, never outshine the open.
80. **It goes with the day:** from sunset it fades, and nights are as they are today, clear and clouded. Under a clouded day it is measured against that day's light.
81. **From above too:** a room of a lower storey, open at the top while an empty storey is in view, is no darker than it is with that storey itself in view, but for the shadow the sun throws. Why it is darker today is found out first: the least must not only hide it.
82. The least is not carried on by the probes (it does not add up from bounce to bounce), leaves reflections as they are, and is the same through traced glass as without it. Classic, WebGL and Bounced light off draw what they draw today, to the last bit.

### Two small steps of a wall let go

83. Which rooms there are asks only walls whose boxes meet; how walls join is kept with the list of walls. The same rooms, the same meshes, to the last number.

Right when: each rule has a test that fails without it; saved houses open unchanged and are drawn unchanged except for rules 77 to 82; in the 40-room house at 2560 x 1440 in the New look with Bounced light on no picture is held up for longer than 33.3 ms by placing any of these things, by the hand emptying or by a change of the tool; all tests pass; the user has tried it and likes it.
