# Roadmap: visuals

Agreed 2026-12-08. **On hold:** the building mechanics come first. Pick this up once
they are complete. Every step still starts with a grilling round; version numbers are
placeholders and shift to follow the mechanics work.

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
