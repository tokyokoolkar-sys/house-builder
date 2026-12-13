# WebGPU trial (ROADMAP B4)

Since v28 (2026-12-14) WebGPU is the default renderer and `?renderer=webgl` forces WebGL (SPEC v28); this file began as the record of a spike on branch `v21-webgpu`, behind `?renderer=webgpu`: what of the New look runs on three's `WebGPURenderer`
(three 0.187, R3F 9.8.2, drei 10.7.9), and what does not. Not a port, and never the default renderer.

Open the app with `?renderer=webgpu` (add `&look=new`, and `&fps` for the meter). Without the parameter, or in a browser
with no `navigator.gpu`, the page is the WebGL app exactly as before: nothing of the trial is loaded (its code is in
separate chunks, `webgpuRenderer`, `EffectsGPU`, `SunSkyGPU`, `three.webgpu` and `three.tsl`, fetched only when chosen).

**Status: written and built, not run in a browser.** The worker could not start a dev server or a browser. Every row
below says what the code does and what is *expected*; "expected, not run" marks each one. The orchestrator fills in
what the browser shows (replace "expected, not run" with works / works differently / broken and the error).

## What was built

| Piece | How, in WebGPU mode |
| --- | --- |
| Choice | `src/scene/renderer.ts`: `rendererChoice()` reads `?renderer=webgpu` once; anything else, or no `navigator.gpu`, is `'webgl'`. |
| Renderer | `Scene.tsx` passes `gl` as an async factory (`src/scene/webgpuRenderer.ts`): `new WebGPURenderer({ canvas, antialias: false, trackTimestamp: ?fps })`, then `await init()`. The Canvas's other props are the same as WebGL's. |
| Effects | `src/scene/EffectsGPU.tsx` in place of `Effects.tsx`: a `RenderPipeline` of `pass(scene, camera, { samples: 4 })` -> `dof` (only with focus blur on) -> `renderOutput` (NEUTRAL tone mapping, sRGB) -> two `outline` nodes (hover and selected) screen-blended -> `film` (intensity 0.1, a guess). |
| Sky | spike bug, cause not found (seen: plain white overhead; the SkyMesh is in the scene, visible, scale 200 inside the 250 m far plane, sun set; halving its size changes nothing). Suspect: the sky's HDR output through the pipeline's tone mapping, or the renderer's own tone mapping (ACES, 4) applied as well as the pipeline's NEUTRAL |
| Meter | CPU works; GPU suspect (seen: 0.6 ms on the 40-room house against 4.9 on WebGL, too low to be the whole frame) |

## The table

| Piece | Result | Notes |
| --- | --- | --- |
| Renderer boot | works (seen) | Expected to work in Chrome/Edge with WebGPU. If the adapter request fails, three's WebGPURenderer falls back to its own WebGL 2 backend silently; the meter's renderer line then says "WebGPURenderer (WebGL 2 fallback)". |
| Tone mapping (NEUTRAL) | works (seen; a little brighter than WebGL) | Expected to work: `renderOutput(..., NeutralToneMapping, SRGBColorSpace)`, with the pipeline's own output transform off so the glow and grain come after it, as in WebGL. |
| Film grain | works differently (seen: finer, lighter) | three's `FilmNode` only brightens (adds up to 110% of the colour where its noise is high); postprocessing's soft-light `Noise` darkens and brightens. Intensity 0.1 is a guess; expect a slightly brighter, different-feeling grain. Animated by TSL `time`. |
| Depth of field (focus blur) | expected, not run: works differently | `dof` with focus distance = camera to the eased pointer point, focal length = the same 0.3 x distance clamped 3..14 m as the WebGL focus range, bokeh scale = Blur strength. three's DOF has another bokeh shape and no half-resolution option; expect a different blur. Toggling rebuilds the pipeline, as WebGL rebuilds its composer. |
| Selection outline | spike bug, cause not checked (seen: a selected wall shows no outline) | Two `OutlineNode`s (edge thickness 1, no glow) take the same mesh lists through `OutlineSelection` (its prop type is now structural). Visible and hidden colours and strengths 5 and 3 as WebGL, screen blend; no blur kernel, so expect harder edges. |
| MSAA | expected, not run | The scene pass has 4 samples, as the WebGL composer's multisampling 4. |
| Sky | expected, not run | `SkyMesh` with the same sun position; the clouds and other uniforms are left at three's defaults, as WebGL's `Sky` is. |
| Environment (PMREM) | expected, not run | WebGPU's `PMREMGenerator.fromScene` (sync after `init()`), at most five rebuilds a second as before. If it fails, the fallback the brief allows (no environment) is not built: report the error. |
| Shadows | expected, not run: may differ | R3F sets `shadowMap.type = PCFShadowMap`; whether WebGPU's PCF honours `shadow.radius` 5 as WebGL does is to check (softer or harder edges). The New shadow fit is unchanged. |
| Transmission glass | works (seen: plants behind the bronze grid and the block wall) | WebGPU draws `MeshPhysicalMaterial` transmission through its own backdrop pass. `transmissionResolutionScale` is a WebGLRenderer property (no such property in r187's common `Renderer.js`): `onCreated` still sets it, it does nothing, so transmission is at full size (costlier). |
| Pattern normals (21b) | expected, not run | Plain `normalMap`/`normalScale` on standard materials; three turns these into node materials. Expected to work. |
| Light pool (8 point lights) | expected, not run | Node lighting supports point lights; intensities change in place. Expected to work; first compile may be slower than WebGL's. |
| Tool overlays drawn with drei `Line` | does not port (seen): `THREE.NodeBuilder: Material "LineMaterial" is not compatible`, then every frame throws `drawIndexed ... Value is infinite` and the whole view goes blank after the first measure click. Needs the tool lines rewritten (e.g. three's `Line2` from `three/webgpu` with `Line2NodeMaterial`) | drei's `Line` draws three-stdlib's `Line2` with `LineMaterial`, a GLSL `ShaderMaterial`, which WebGPURenderer cannot draw. Used by: measure, floor, roof, void and knife tools, rooms and zones outlines, snap marker, void meshes, elevation marks, the group turn ring. Expect those lines missing and a console warning per material. |
| Build grid | expected, not run | `lineSegments` with a basic material: expected to work. |
| Labels (drei `Html`) | expected, not run | DOM, not drawn by the renderer: expected to work. |
| Walk | expected, not run | Same scene and effects; expected to work. |
| Plan | works (seen) | The orthographic camera is a new default camera; the pipeline and outline nodes are rebuilt for it (they depend on the camera). Plan draws Classic. |
| Elevation | expected, not run | As Plan. |
| Picking / hover | picking works (seen: a click selected the wall); hover glow not seen | CPU raycasting, independent of the renderer: expected to work. The hover glow is the outline row. |
| Meter | expected, not run | CPU: works as before (the pipeline's scene pass renders from inside its own render; the wrapper counts the outer call only). GPU: from timestamp queries when the device has `timestamp-query` (three's pool sums all passes since the last read, so each read is shared out over the frames it covers); otherwise "GPU n/a". The renderer line gives no GPU name (WebGPU's adapter info is not read). |
| Classic look in WebGPU mode | works differently (seen: house, lawn, shadows right; the paper backdrop reads paler) | Backdrop, the fixed lights and the Classic materials run unchanged through node materials; tone mapping and grain as above. Classic's look in WebGPU is therefore close to, not identical with, WebGL's. |

## Console errors seen

None recorded: not run. Expected: a warning per drei `Line` (`LineMaterial` is a `ShaderMaterial`); three's notice if
WebGPU falls back to WebGL 2.

## three.js and R3F issues met while writing it

- R3F's `GLProps` factory type (`node_modules/@react-three/fiber/dist/declarations/src/core/configuration.d.ts`,
  `DefaultGLProps['canvas']`) clashes with the DOM's `OffscreenCanvas` ("Two different types with this name exist"), so
  the factory takes `{ canvas: object }` and casts. R3F's `RootState.gl` is typed `WebGLRenderer`, so the trial casts
  to `WebGPURenderer` where it needs it.
- `transmissionResolutionScale` exists only on WebGLRenderer
  ([src/renderers/WebGLRenderer.js](https://github.com/mrdoob/three.js/blob/r187/src/renderers/WebGLRenderer.js));
  not in [src/renderers/common/Renderer.js](https://github.com/mrdoob/three.js/blob/r187/src/renderers/common/Renderer.js).
- `FilmNode` brightens only
  ([examples/jsm/tsl/display/FilmNode.js](https://github.com/mrdoob/three.js/blob/r187/examples/jsm/tsl/display/FilmNode.js)).
- The timestamp pool returns the sum of every pass since the last read
  ([src/renderers/webgpu/utils/WebGPUTimestampQueryPool.js](https://github.com/mrdoob/three.js/blob/r187/src/renderers/webgpu/utils/WebGPUTimestampQueryPool.js)).
- `PostProcessing` is deprecated in r187 in favour of `RenderPipeline`
  ([src/renderers/common/RenderPipeline.js](https://github.com/mrdoob/three.js/blob/r187/src/renderers/common/RenderPipeline.js)).

## Changes to WebGL files (behaviour unchanged)

- `Scene.tsx`, `sky/Lighting.tsx`: one branch on `rendererChoice()`; WebGL keeps the same props and components.
- `sky/SunSky.tsx`: the sky is made through a kit; WebGL's kit is the old code (`new Sky()`, its `sunPosition` uniform,
  `createEnvironmentBuilder`). `sky/environment.ts`: `build` returns a structural `EnvironmentMap`, `NIGHT_GROUND` exported.
- `highlight/OutlineSelection.tsx`: its prop type is structural (`OutlineTarget`), which postprocessing's `OutlineEffect` fits.
- `meter/Meter.tsx`: a WebGPU branch before the WebGL one; `meter/timing.ts`: a render call made inside another is counted
  once (WebGL never nests its render calls, so its numbers do not change).

## Seen in the browser (orchestrator, 2026-12-13)
In the app's built-in browser (Chromium with WebGPU, an 800 px wide pane; frame rate not readable there because the pane ran as a background page at 3 FPS). No console errors in WebGPU mode. Rows marked "seen" above were checked by eye; the rest stay "expected, not run". The normal WebGL path was compared against main in the same pane and session: Classic within 2 on seven houses, New within 3 on four.

## Speed (seen, visible pane, 2026-12-13)
40-room house, New, camera turning every frame for 5 s, built-in browser pane 1379x1946 at a 197 Hz display: WebGPU 196 FPS (frame interval median 4.9 ms, p95 6.4; render CPU 4.4 ms), WebGL 197 FPS (5.0 / 6.1 ms; render CPU 3.7, GPU 4.7). Both sit at the display rate, so this shows no speed gain from WebGPU and no loss; the GPU timer in WebGPU mode is not trusted.

## Verdict
The trial boots and draws the house, glass and Classic on WebGPU with no new speed. Not ported: every drei `Line` (all drawing tools; it blanks the view), the sky, the selection outline, the GPU meter. B4 is "trial done, port not done"; the port list goes on the user's end list with the WebGPU decision.

## Port (v27, 2026-12-14)

The rows above are the trial as it was. After the port, seen in the built-in browser (rows not listed are unchanged):

| Piece | Result |
| --- | --- |
| Tool lines | works (seen): `src/scene/lines/Line.tsx` draws three's WebGPU `Line2` with `Line2NodeMaterial`; measure line, dashes, see-through lines, depth test off and draw order all seen. |
| Tone mapping and grain | works, same as WebGL (measured): tone mapping stays linear, glow and postprocessing's soft-light grain are blended in linear, sRGB at the end. The trial's "a little brighter" was 14%; now cottage New 170.7 vs 171.1 mean, Classic equal within 1/255. |
| Sky | works (seen): blue, with WebGL's clouds; the white overhead did not reproduce. Clouds stand still as in WebGL (SkyMesh drifted with three's global time, which slowly changed the environment light). |
| Environment (PMREM) | works (measured: the lawn under environment light alone matches WebGL). |
| Selection outline | works (seen and probed): the node gets the selected meshes; on a light wall the white edge is as faint as WebGL's. |
| Meter | fixed, not cross-checked: GPU is the sum of the last frame's tracked passes (r187 returns that frame, not a sum over frames; probed: three passes, 0.13 + 0.85 + 0 ms). 1.0 ms on the default house, WebGL reads 3.6; the two timers may not measure the same work, so the numbers are not comparable. |
| Depth of field | works (seen). |
| Walk, Elevation | work (seen). |
| Shadows, glass, labels, grid | work (seen); four reference houses within 0.4 mean, max 3 of WebGL (16x24 cell grid, daytime). |
| Selection and hover on a dark object | work (seen on merged main: white outline round a selected roof, warm edge on hover). |
| First load | slow: the 40-room house took about 10 s to first draw in the production build (node shaders compile); WebGL draws at once. |
| Not seen | Plan view lines under the orthographic camera through the real `LineGPU` (only the measure line and hand-built test lines were seen), night with the pool lights lit (every capture was daytime), tablets. |

Verdict: the New and Classic looks draw on WebGPU as on WebGL, with no speed gain at the display rate. Making it the default is the user's decision.
