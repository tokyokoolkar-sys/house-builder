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

Gaps found 2026-12-08 from `SPEC.md` and the code, ordered by how much each blocks
free design.

1. **Editing tools.** Box select and Shift-click to select several objects; copy, paste
   and duplicate (today the only Ctrl shortcuts are undo and redo); move, rotate and
   mirror a group; typed sizes while drawing ("4.2 m"); a measure tool; add a point
   to a wall or roof edge.
2. **Fixed limits.** Lot fixed at 24 × 24 m and flat; every wall 15 cm thick and centred
   on its line (want thickness per wall, and drawing by the inside or outside face);
   stairs only straight, 4 directions, 0.9–1.2 m wide (want L, U and spiral stairs,
   landings, ramps).
3. **Roof freedom.** Hip, shed (single-slope), butterfly and mansard roofs; skylights and
   dormers; gable end walls that follow the roof's slope (roofs linked to their walls).
4. **Section and level play.** Split levels and half levels; walls on platforms and
   steps onto platforms (deferred since v5); check how far a cantilevered upper floor
   works with today's balcony slabs.
5. **Openings and facade.** Corner windows that wrap a corner, arched openings, curved
   doors and curved bare holes; screens, louvres and cladding as their own layer
   (the glass-block wall in B2 needs this).
6. **Site.** Terrain and slopes, paths, fences, pools, planting.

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

1. **Materials and sky.** Poly Haven textures (CC0, 1k–2k JPG, GL normals),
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
4. **Move to WebGPU.** Switch three.js's renderer from WebGL to WebGPU, same look as
   before, FPS checked against step 3. Check whether three's WebGPU renderer and R3F
   are mature enough first.
5. **Research round** (`research` skill), before any raytracing code. Read the original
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
6. **Raytracing test, then shadows and indirect light.** Compute-shader rays,
   about one per pixel, frames blended over time, a denoiser, BVH rebuilt on each edit
   (a house is a few thousand triangles, so the rebuild should take milliseconds).
   Built first as a throwaway test on a real house on the user's machine. **Stop
   and decide here** if it can't hold 20 FPS.
7. **Raytraced glass.** Accurate reflections and see-through glass, better denoising.
8. **Later, maybe.** Caustics, subsurface scattering, a photo mode with full
   path tracing for still images.

## Decided against

- **Game engine (Unreal, Unity, Godot):** rewriting every rule from v1–v7, desktop only,
  and the effect only on raytracing GPUs.
- **Raytracing only in a photo mode:** the user wants it while editing.
- **Real displacement:** moves the actual geometry, so needs very dense meshes; normal
  maps and POM instead.

# C. Presenting the work (last)

What an architect needs to show their work: a 2D plan view with dimensions, room names
and areas, a reference image to trace over (a sketch or plot plan), and more than one
saved project (today one house in browser storage, plus export and import).
