# Research: textures that do not visibly repeat

Written 2026-12-20, for a later version of its own (END-LIST: "textures repeating visibly across the app", raised in v45 round 2 over `asphalt_04`'s cracks). Research only: nothing is built, nothing in `src/` changed. Code facts are from `main` at `dd4e0ca` and `node_modules/three` 0.187.0; the v45 street maps are not on `main` yet (they are being built in `hb-v42`, which this note did not open).

Labels used below: **read** (I opened the file or the paper text), **summary** (a web fetch returned a summary of the page; I did not read the page myself), **estimate** (my arithmetic, not measured), **unverified** (not checked at all).

## Recommendation

**Hex-tiling after Mikkelsen (2022), written by us once in GLSL and once in TSL, applied only to stochastic textures. A mean-1 macro variation layer is a possible second step for the rest; it is outlined, not designed.**

- **What it does.** The texture plane is cut into a triangle lattice; each lattice point is the centre of a hexagonal tile that reads the source texture at a random offset (and, for textures with no direction, a random rotation). Each fragment blends the three nearest tiles with sharpened barycentric weights. It samples the original maps, so the worker, `photo-normalise.mjs` and the catalog list need nothing new.
- **Which textures.** Stochastic ones: asphalt, concrete, plaster, render, sand, gravel, rock, terrain, snow, dirt. For catalog textures, Poly Haven's `categories` (in `catalog.json` for all 885 entries) can drive a per-id flag, with a short hand list of overrides. v45's street maps (`asphalt_04`, `concrete_floor_01`) are bundled, not catalog textures (DECISIONS v45 Q3), so the catalog path never reaches them. They are flagged by hand on the street's own materials: asphalt and concrete on, the kerb's painted bands off. Structured textures with a regular grid (brick, tiles, roofing, floor boards, woven fabric, every drawn pattern, glass patterns) stay on plain tiling. This is untested, not settled. Neither paper shows a regular-grid texture: every example I looked at is stochastic or irregular (Mikkelsen Figs. 5-7: grass, rock, leopard spots, gravel, terrain, pebbles; Burley Fig. 13: dry grass, a pebble wall, gravel). My reasoning: a random offset puts the mortar courses and board joints of neighbouring tiles at different heights, so they break where the tiles blend. Burley's Fig. 10 caption says the tile structure itself shows at γ ≥ 8. Against the exclusion, his Fig. 13 shows a pebble wall in rough courses improving at γ = 8, so cobbles and rock are borderline cases to look at. Brick goes into the spike to settle it (Checks, item 1).
- **What it does not do.** Hex-tiling removes the grid, not the recurrence. A recognisable feature (a long crack) still appears again, at irregular places and angles instead of every 3 m. Without rotation, distinct pebbles all pointing the same way still read as repetition; random rotation fixed that (Mikkelsen §4, Fig. 6, seen).
- **Same on both renderers.** WebGL: one shared `onBeforeCompile` that replaces three chunks of `MeshStandardMaterial`. WebGPU: two more node slots (`colorNode`, `roughnessNode`) beside the existing `contextNode` and `normalNode`, still one shared graph. Both use the same hash, so the tiles land in the same places and the two renderers match.
- **Normals.** Blend them as height derivatives (surface gradients), each counter-rotated by its tile's rotation, as in Mikkelsen's Listing 3. The tangent frame stays on the continuous UV.
- **Mip levels.** All nine samples use explicit gradients: the screen derivatives of the continuous UV, rotated per tile (`textureGrad` / TSL `getTextureGradient`).
- **Cost.** 9 texture fetches per fragment instead of 3, plus roughly 150-250 ALU operations. **Estimate:** 0.3-2 ms a frame on the RTX 3060 when hex-tiled surfaces fill a 2-megapixel canvas. The canvas allows dpr up to 1.75 (`src/scene/Scene.tsx:63`), so a full-HD window can be about 6.4 MP, which scales this to roughly 1-6 ms. The 20 FPS line is 50 ms. Measured steady frames are about 10-15 ms (40-room house, WebGPU, Bounced light On, DECISIONS v36 Q27), and traced glass filling the frame has a p95 of 35 ms (DECISIONS v32). Both leave room. The exception is an edit refresh with Bounced light, measured at about 22 FPS (DECISIONS v29 ship decisions), which leaves about 4.5 ms; the top of the estimate goes over the line there. The nearest measured precedent is the v33 POM spike, a per-fragment multi-sample loop: +0.04-0.27 ms.
- **Not chosen.** Histogram-preserving blending (Heitz and Neyret 2018) needs a transformed texture plus an inverse table per map, a pre-filtered table per mip level, and it rules out rotating normal-map tiles. The random-offset grids (Quilez, texture bombing) cost 4-9 fetches per map for a weaker result. three r187's own hex code (MaterialX loader) is a useful reference but not usable as it stands: its sampling and normal path live in the loader's compile step and are WebGPU-only, its defaults randomise scale, and it does not counter-rotate normals.

## What the app draws today, and where maps are assigned

Searched `src/` for `map`, `normalMap`, `roughnessMap`, `colorNode`, `normalNode`, `contextNode` and `onBeforeCompile` assignments (tests excluded). Material families:

| Family | Where maps are set | Maps | Texture kind | Hex-tiling? |
|---|---|---|---|---|
| Finishes: Poly Haven catalog textures (v40), on walls, floors, roofs, trim and stairs | `src/features/finishes/materials.ts:256-258` (`takeMaps`), stand-ins `:212-214`, copies `:407-409`; WebGPU nodes `src/features/catalog/catalogNodes.ts:27-45`, slots `src/features/catalog/nodeSlots.ts:12`; samplers `src/features/catalog/catalogMaps.ts:51-60` | colour, normal (re-centred in the worker), roughness | 885 ids, stochastic and structured | **Yes, the main target**, per id |
| Finishes: v31 photo maps (brick, oak, shingle) | `materials.ts:138-139` (`paintPhoto`), `src/features/finishes/photo.ts:112-188` | colour (neutral detail map), normal | all three structured | No; macro layer only |
| Finishes: drawn kind patterns, New normal maps | `materials.ts:336` (`finishTexture`), `:118-119` (`finishNormalMap`); `src/features/finishes/textures.ts`, `normalMaps.ts`, `patterns.ts` | canvas colour and Sobel normals | structured (bricks, boards, tiles) | No; macro layer only |
| Facade pattern finishes (terracotta, corten, aluminium, timber, GRC) | `src/features/facade/pattern/patternMaterials.ts:63-65` | drawn colour and normal | structured | No |
| Glass patterns (ribs, blocks, hammered) | `src/features/glass/glassMaterial.ts:134`; it already owns an `onBeforeCompile` (`:141`, `src/features/glass/lensGL.ts`) | normal | structured | No |
| Ground bands and lawn speckle | `src/scene/Diorama.tsx:34,41,102`, `src/features/street/StreetLayer.tsx:43`; maker `src/scene/textures.ts` (`speckleTexture`, 512 px canvas) | colour | stochastic, procedural | Optional; low priority |
| Street: carriageway, sidewalk, kerb (v45) | on `main` plain colours, `StreetLayer.tsx:65-69`; v45's photo maps are **pending on the v45 branch, not located** | colour, normal (+ roughness?) | asphalt and concrete stochastic; kerb bands structured | **Yes**, asphalt and concrete |
| Readers of maps, not drawers | Bounced light albedo `src/scene/gi/albedo.ts:145-159` (mean only); traced glass hit records `src/scene/gi/glass/records.ts:141-160`, layers `textureLayers.ts` (512² copies, plain repeat) | — | — | See "Effects" |

Facts that shape the design:

- UVs are in metres (`src/features/finishes/uv.ts`), and a texture's density is `unit / (size * scale)` (`catalogRules.ts:76-78`). Hex-tile size is therefore a fixed fraction of one texture copy, whatever the surface.
- Plain tiling hides any UV jump of a whole number of copies; hex-tiling does not, because its lattice does not repeat with the texture. Wherever a geometry builder starts UVs afresh per piece, or shifts them by whole copies, a hex-tiled surface would show a seam that it hides today. I did not survey the builders for this (**unverified**); the spike should look at long walls built in pieces and at road segments.
- On WebGPU, every catalog id is one GPU texture at repeat 1; its scale and turn live in the material's nodes (`catalogNodes.ts:22-31`), and all catalog materials share **one** shader graph (`catalogNodes.ts:5-8`). On WebGL each material gets its own `Texture` on the shared source, with `repeat` and `rotation` (`materials.ts:244-252`).

## The approaches

### 1. Hex-tiling (Mikkelsen 2022, "Practical Real-Time Hex-Tiling", JCGT 11(2))

Read: the paper's full text (18 pages) and the appendix listings.

- **Method.** The UV is scaled by 2√3, skewed onto a triangle grid, and split into barycentric weights w1-w3 and three integer vertices (Listing 1). Each vertex hashes to an offset (Listing 2) and a rotation (Listing 6). The sample point is rotated about its tile centre and offset (Listings 3-4). The weights are raised to γ = 7, multiplied by a per-sample metric δ, renormalised (§2, Eq. 1), and optionally shaped by a contrast S-curve with parameter r (Eq. 5, Listing 8). Stated defaults: γ = 7, β = 0.6 (§3); r = 0.5 means "no impact", and "a conservative choice is in the range r ∈ [0.65, 0.75]" (§4). In Fig. 7, albedo and roughness use r = 0.75 and normal maps r = 0.5.
- **Colour metric.** δ is luminance, `0.4 + 0.6·lum` (Eq. 4). The paper says colour is a "trade-off in quality when observed side by side" against histogram preservation, but "the compromise is acceptable" (§1).
- **Cost per fragment.** Three `SampleGrad` per map (Listings 3-4), so 9 for colour, normal and roughness. The grid and hashes are shared; each map adds a weight computation. **The paper gives no timings.**
- **Normal maps.** Each sample becomes a height derivative, `-(n.x, n.y)/n.z` (Listing 9), is rotated back by its tile's rotation (`d1 = mul(rot1, d1)`, Listing 3), and is blended. The normal is `normalize(float3(-deriv.xy, 1.0))` (§3). Why blend derivatives: "the derivative is a linear operator", so blending them is equivalent to blending heights (§2.1). Rotation needs the counter-rotation: "we must rotate each sample with respect to its hex tile prior to blending" (§3). Skipping it turns each tile's light direction by that tile's angle. The weight metric for normals is the sine of the slope (Eq. 3).
- **Mipmapping and derivatives.** "We must use SampleGrad() due to the randomized offset" (§3). The gradients are `ddx(st)`, `ddy(st)` of the continuous UV, rotated with the tile (`mul(dSTdx, rot1)`). With implicit derivatives, every 2×2 pixel quad that straddles a tile border sees a jump of a whole offset and drops to the smallest mip, which draws the hex borders as lines. Quilez makes the same point (summary).
- **Directional textures.** Rotation strength is an argument (`rotStrength`, Listing 6), so 0 turns rotation off for grain, streaks or anything with a direction.
- **Precondition the app already meets.** The demo README asks for a normal map whose average normal aligns well with +Z (summary of `github.com/mmikk/hextile-demo`). The app re-centres every catalog and photo normal map to exactly that (`src/features/catalog/recentre.ts`, `scripts/photo-normalise.mjs`).
- **Licence.** The paper is CC BY-ND 3.0 (p. 18). The demo repo lists the MIT licence (summary). Writing our own code from the paper's equations avoids both questions.

### 2. Histogram-preserving stochastic sampling (Heitz and Neyret 2018; Burley 2019)

Read: Burley's full text. Heitz and Neyret: **the paper body was not reachable** (HAL served a bot wall). It is described here from Mikkelsen §1, Burley §1 (both read) and the authors' abstracts (summary).

- **Method.** It uses the same three-tile triangle lattice. Each texture is transformed offline into a Gaussian-distributed texture T. The shader blends three samples of T, restores the variance lost to blending, and maps back through an inverse table T⁻¹ (Mikkelsen §1; Burley §1). Heitz and Neyret did the transform in 3D with optimal transport, "several minutes for a 256 × 256 texture" (Burley §1). Burley's per-channel 1D tables are "trivially built on texture load" (§1), with a truncated Gaussian and a soft-clipping contrast operator to avoid clipping (§3), optional YCbCr blending with luminance-only preservation (§4), and exponentiated weights (§5). Deliot and Heitz (GPU Zen 2, 2019) use three 1D transforms in the histogram's eigenspace and add a table pre-filtering step for mip levels (abstract, summary).
- **Variance restoration.** The blend `x̂ = Σ w'i·xi` loses contrast. With `W = √(Σ w'i²)` it is restored by a linear expansion about the mean, `(x̂ − ½)/W + ½` in the Gaussianized space (Burley Eq. 2, Algorithm 2).
- **Cost per fragment.** 3 fetches of T per map plus 1 fetch of T⁻¹. Burley's Table 1 is a CPU timing (a 4K image from a 256² input on a 24-core Xeon, 56-75 ms), so it does not transfer to a GPU. Heitz and Neyret claim "more than 20 times faster" than procedural-noise methods (abstract, summary). No GPU figure was read.
- **Normal maps.** Mikkelsen: randomised rotation "is only possible with normal maps when histogram preservation is disabled", because "the directionality is unknown until blending has already taken place" (§3). He adds that for normal maps histogram preservation "has less relevance" (§2).
- **Mip levels.** T⁻¹ must be pre-filtered per mip level (Deliot and Heitz, summary). Without that, the mean colour drifts at a distance. The same explicit-gradient rule as hex-tiling applies to the three samples.
- **Fit for this app.** The worker would have to build T and T⁻¹ for every id (`catalogWorker.ts`). The shader would read T instead of the photo, so the stand-ins, `meanLinear` and the traced-glass layers would all need to know about T. No rotated normals. That is more work for a gain Mikkelsen finds small: on normal maps "it is very difficult to tell which is which" (§4), and on colour the difference shows mainly side by side (§1, §4). **Not recommended.** One part is worth keeping: if hex-tiled colour looks washed out, the variance step works on plain samples too, around a known mean. The app already stores that mean per texture (`userData.meanLinear`, the catalog's `mean`): `x̂' = μ + (Σ w'i(xi − μ)) / W`, clamped. It is mean-preserving in expectation; clipping is the risk Burley §3 describes. **Unverified in the app.**

### 3. Random per-tile offset and rotation with blending (Quilez; GPU Gems "Texture Bombing")

Summary only (both pages fetched by a helper and summarised; not read by me).

- **Quilez, "texture repetition".** Technique 1 gives each square tile a hashed offset and mirror and blends four neighbours with a smoothstep, so 4 samples. Technique 2, smooth Voronoi bombing with random offset, scale and rotation, takes 9 samples. Technique 3 picks between offset copies by a low-frequency noise index, so 2 samples. All use `textureGrad` with the continuous UV's derivatives. Mirroring flips the normal map's x or y, so normals need sign flips. Pure offsets need nothing.
- **Glanville, GPU Gems ch. 20.** Places randomly positioned copies per grid cell and checks 4-9 neighbour cells. It predates explicit-gradient advice; its only mip advice concerns the random-number texture.
- **Fit.** Square grids show their axes more than a hex lattice does, and the 4- and 9-sample versions cost more than hex-tiling for less. Technique 3 is the one cheaper fallback (2 fetches a map, offsets only, so no normal rotation). It blends in wide soft zones that ghost on high-contrast textures, which is the ghosting Burley §5 addresses with exponentiated weights.

### 4. A second, large-scale variation layer (macro variation, detail maps)

Sources thin: Epic's "Adding Detail Textures" page (summary) and Unreal forum threads on macro variation (summary). No primary paper was found; this section rests mostly on reasoning.

- **Macro variation.** A low-frequency factor, metres across, multiplies albedo (and roughness, gently). It can be a small shared noise texture read once in world space, or ALU noise: three r187 exports MaterialX Perlin and fractal noise to TSL (`mx_noise_float`, `mx_fractal_noise_float`, `src/nodes/materialx/MaterialXNodes.js:67,102`, read). It breaks the large-scale sameness (equal brightness every 3 m). It **does not** remove a repeated distinct feature: the same crack still appears every 3 m, only tinted differently. Cost: 1 fetch or about 50-100 ALU (estimate). Give it mean 1 and the colour means that Bounced light and the photo gain rely on stay true.
- **Detail maps.** A finely repeated map layered over the base, for close-up resolution. Epic notes they can add "two or more additional texture lookups" (summary). They hide pixelation near the camera, not repetition at a distance, so they are not useful for this problem.
- **Fit.** The macro layer is the only one of these approaches that suits structured textures: it leaves brick courses and board joints intact. It is a possible second step after hex-tiling, not part of the first build.
- **How it would plug in (outline, not designed).**
  - *Coordinate:* world position, not UVs. The metre UVs start afresh on every surface, so every wall would get the same blotches in the same place. 3D noise of the world position needs no projection and has no seams at corners.
  - *WebGL:* a world-position varying. Today's standard program declares `vWorldPosition` only under `USE_TRANSMISSION` (`ShaderLib/meshphysical.glsl.js:5-9, 52-56`, read), so the hook must add its own varying plus a GLSL noise function.
  - *WebGPU:* `positionWorld` in TSL, in `colorNode` and `roughnessNode`.
  - *Scope:* it touches every "macro layer only" family: photo maps, drawn kinds, facade patterns, and possibly the ground. Those are non-catalog materials whose node slots are null today, so each gets a new program or pipeline key.
  - *Amplitude:* a factor of `1 + a·noise` with a of about 0.05-0.1, so its mean stays 1.
- **Cost.** Estimate: under 0.2 ms with a small noise texture, more with ALU noise.

### 5. What three r187 already offers (read)

- **Core (`src/`): nothing for stochastic or hex tiling.** Searched `src/` and `examples/jsm/` for `stochastic`, `hextil`, `norepeat`, `histogram`, `tilebreak`. Core has `triplanarTexture` (`src/nodes/utils/TriplanarTextures.js`), MaterialX noise, and the hooks below.
- **`examples/jsm/loaders/materialx/MaterialXHextile.js` (183 lines).** A TSL port of MaterialX's `hextiledimage` and `hextilednormalmap`, which follow Mikkelsen 2022. `mxHextileCoord` returns three coordinates, three rotated and scaled gradient pairs, and the weights. The compile step samples with `.grad()` (`compile/MaterialXCompileRegistry.js:514-525`) and blends with Schlick's gain (`:544`). Three things stop us using it directly:
  1. **Its normal path does not counter-rotate.** It blends the raw texels and hands them to `normalMap()` (`MaterialXCompileRegistry.js:553-570`, `:405-414`), and `mxHextileCoord` does not even return the rotations. With rotation on, every tile lights at the wrong angle.
  2. **Its defaults randomise scale** (`scalerange` 0.5-2, `scale` 1.0, `MaterialXNodeInterfaceRegistry.js:311-313`), which breaks the app's real-size textures. Rotation defaults to full strength over 0-360°. MaterialX's own spec gives `rotation` 0.0 (summary), so three's default differs. **Unverified** which is current upstream.
  3. **Only the two lattice functions stand alone.** `mxHextileCoord` and `mxHextileComputeBlendWeights` are exported and import only `three/tsl`, so they can be imported from TSL as they are. The sampling and the normal path are inside the loader's compile step, and TSL means WebGPU only for this app.
  
  So: a reference for the TSL side. Either import the coordinate function with scale strength 0, recompute the per-tile rotations (it does not return them), and add our own sampling and counter-rotation; or fork the ~180 lines, which is simpler. Colour, roughness and normal must share one set of tile coordinates.
- **TSL hooks this needs (read).**
  - A texture node reads `builder.context.getUV` when it has no UV of its own (`src/nodes/accessors/TextureNode.js:472-483`), and `builder.context.getTextureGradient` when it has no gradient (`:535-544`). The context path passes both the UV and the gradients through the texture's matrix.
  - With an explicit UV the matrix is dropped. A texture node applies the matrix only when it was made with no UV (`setUpdateMatrix(uvNode === null)`, `:190`), and `clone()` passes the UV on (`:1026-1036`). So `texture(t, uv)` and `.sample(uv).grad(dx, dy)` end with the matrix off for both the UV and the gradients (`:804-812`, `:929-937`). `.sample(uv)` alone keeps the matrix on the UV but has no gradients, and an explicit `.grad()` is never passed through the matrix (`:535`). This is my reading of the source; I did not run it. Either way, a `Texture` whose `repeat` matters (the photo maps, WebGL-style catalog copies) needs the context path, or the repeat folded into the UV by hand.
  - `colorNode` replaces the whole `color × map` term (`src/materials/nodes/NodeMaterial.js:835`; `MaterialNode.js:127-139`). `roughnessNode` replaces `roughness × roughnessMap.g` (`MeshStandardNodeMaterial.js:159`; `MaterialNode.js:195-201`).
  - A plain `MeshStandardMaterial` drawn by `WebGPURenderer` is converted by copying every property (`src/renderers/common/nodes/NodeLibrary.js:45-65`), which is why the app's node slots on plain materials work.
- **`examples/jsm/tsl/WebGLNodesHandler.js`.** It lets `WebGLRenderer` draw node materials (`WebGLRenderer.js:1077`). Its header lists "Transmission not supported" among other limits. Not a route for this app: glass uses transmission, and every WebGL material would change path.
- **Third party: `three-hex-tiling`** (Ameobea, MIT; summary). It patches `MeshStandardMaterial` and `MeshPhysicalMaterial` through `onBeforeCompile` for `map`, `normalMap`, `roughnessMap` and `metalnessMap`. It is "tested with Three.JS versions 0.151 through 0.173", not 0.187, and WebGL only. It installs its own `onBeforeCompile`, which would collide with the app's own hooks and cache-key rules. Whether it counter-rotates normals is not stated. Reference only.

## How it would plug in

### WebGL (`MeshStandardMaterial`, shader chunks)

- **One shared `onBeforeCompile` function** for every hex-tiled finish, with a fixed `customProgramCacheKey`, as `lensGL.ts` does for glass. three keys a program by the hook. On or off is decided by whether the hook is set (or by a `defines` entry); both are part of the program key, so a surface without hex-tiling keeps today's program and pays nothing. The hook goes on together with the stand-ins, as the WebGPU node slots do (`materials.ts:220-228`), so the swap to the real maps does not build a new program. Per-material values (rotation strength, contrast r, hex size) go in uniforms added inside the hook: `onBeforeCompile` runs per material and `materialProperties.uniforms` is per material (`WebGLRenderer.js:2262-2276`, read). Glass keeps its own hook; no glass is hex-tiled.
- **Replace three includes** (names read in `ShaderLib/meshphysical.glsl.js:182-190`):
  - `#include <map_fragment>`: three gradient samples of `map` at `vMapUv`, blended, times `diffuseColor`.
  - `#include <roughnessmap_fragment>`: three samples of `.g`, blended, into `roughnessFactor`.
  - `#include <normal_fragment_maps>`: three samples become derivatives, counter-rotated, blended, normal-scaled, then `normalize(tbn * vec3(-d, 1))`.
  - The catalog's three maps share one transform per material (`materials.ts:247-251`), so `vMapUv`, `vNormalMapUv` and `vRoughnessMapUv` are equal and the lattice is computed once.
- **Tangent frame.** `getTangentFrame` builds the frame from screen derivatives of `vNormalMapUv` (`ShaderChunk/normalmap_pars_fragment.glsl.js`, read). That UV is continuous and already includes the catalog turn, so the frame is right as it is. Only each tile's own rotation is undone.
- **Gradients.** `textureGrad` is available: the program is GLSL ES 3.00 (`WebGLProgram.js:767-787`, read). Gradients are `dFdx(vMapUv)` and `dFdy(vMapUv)`, rotated per tile. Whether the driver keeps anisotropic filtering with explicit gradients is **unverified** (expected, from memory).

### WebGPU (TSL, the app's node slots)

- **Slots.** Add `colorNode` and `roughnessNode` to `NODE_SLOTS` (`nodeSlots.ts:12`) and keep `normalNode`. `contextNode` can stay for the scale and turn. Order matters: three keys a shader by the material's own properties in order (`nodeSlots.ts:5-7`). The slots must be set on every finish material, as today (`materials.ts:348`).
- **One graph.** All per-material values come through `materialReference('userData.…')`, as `UV_KEYS` do now, so every hex-tiled catalog material shares one shader. A second, non-hex graph serves structured ids.
  - `colorNode` = `materialReference('color')` × hex blend of `map`.
  - `roughnessNode` = `materialReference('roughness')` × hex blend of `roughnessMap.g`.
  - `normalNode` = `TBNViewMatrix` × the counter-rotated derivative blend, after the turn is undone as `catalogNormal` does now (`catalogNodes.ts:33-42`).
- **Nine samples.** Use nine distinct `materialReference(<map>, 'texture')` nodes, each inside a `context({ getUV, getTextureGradient })` that gives one tile's coordinate and rotated gradients. That way the texture matrix is applied to both (see section 5). Whether one reference node wrapped in three contexts would build three separate samples is **unverified**: three caches a node's built output per builder, so use distinct nodes.
- **Copies.** `copyNodeSlots` loops over `NODE_SLOTS`, so Bounced light's marked copies (`ddgiSystem.ts:1060`) pick up the new slots. `catalogShapeCopy` sets the two slots by hand (`materials.ts:401-406`) and must set the new ones. The v33 finding stands: a material whose nodes are dropped from the compile-ahead copy builds its real pipeline at the switch (one 170-285 ms frame, DECISIONS v33).
- **Pipelines.** Expect one or two new render pipelines a page (hex on and off). Count them, as v33 did (POM added 4-7).

### The street (v45), outside the catalog

The street's maps are bundled with the app (DECISIONS v45 Q3), not catalog textures, so none of the above reaches them: not `materials.ts`, not the catalog graph, not the category flag. The same shared function must be installed on the street's own materials on both renderers: the WebGL hook, and on WebGPU the `colorNode`, `roughnessNode` and `normalNode` props. On `main` those materials are the `<meshStandardMaterial>` elements in `StreetLayer.tsx:65-69`; where v45 puts its textured ones is not known yet. Flag by hand: carriageway and sidewalk on, kerb bands off. Street UVs must be continuous across a road's length for the lattice to be continuous; v45's road geometry was not checked.

### The shared function

The lattice, hash, rotation, weights and derivative conversion are about 60 lines in each language. Use one hash that is exact in both GLSL and WGSL: an arithmetic `fract` hash like three's `mxHextileHash`, not Mikkelsen's `sin`-based Listing 2, whose `sin` precision differs between GPUs (**from memory, unverified**). A golden test can pin the tile ids, offsets and angles for a few UVs in plain JS. The repo already does this for shader maths (`src/scene/gi/glass/shaderTestKit.ts`).

## Effects on Bounced light, traced glass, normalisation and memory

- **Bounced light (DDGI).** A ray sees one albedo per object: the material colour × the map's mean (`albedo.ts:145-159`, read). Hex-tiling changes no mesh, no BVH and no probe work. It can shift the drawn mean: Mikkelsen's luminance metric weights bright samples up (Eq. 4), so the hex-tiled surface can read slightly brighter than `meanLinear`. The surface on screen and its bounce colour would then disagree a little. With γ = 7 the blend zones are narrow, so I expect the shift to be small (**unverified**). Two fixes if it shows: β = 0 for colour (plain sharpened barycentric weights, mean-preserving in expectation), or the mean-anchored variance step in section 2. **To measure:** the mean of a hex-tiled render of each stochastic id against its `mean`, on the CPU from the 1k JPG or on a float target.
- **Traced glass.** A catalog texture is already traced as its mean (`records.ts:141-149`), so hex-tiled catalog surfaces look the same in a glass reflection as they do now. Photo and drawn maps are traced from 512² layers with their plain repeat (`textureLayers.ts`). They stay un-hexed under this plan, so reflections still match the screen. If a hexed texture is ever given layers, the trace must call the same function or its reflections will show the repeat.
- **Normalisation.** Nothing new offline: hex-tiling samples the stored maps. The photo maps' neutral detail form (mean 1/H, `photo.ts:1-7`) and the re-centred normals are compatible, and the re-centring is the precondition the hex demo names. Histogram preservation would have added a per-map T and T⁻¹ to the worker.
- **Memory.** No new textures: offsets and angles come from a hash. The macro layer adds at most one small shared texture, or none with ALU noise. The 16-texture cap (DECISIONS v40) is unaffected.

## Cost on the 20 FPS budget

| | Fetches per textured fragment | Extra ALU | Extra GPU time, full 2 MP coverage, RTX 3060 |
|---|---|---|---|
| Today | 3 (colour, normal, rough), trilinear, anisotropy 8 | — | — |
| Hex-tiling, 3 maps | 9 with explicit gradients | ~150-250 ops | **estimate 0.3-2 ms** |
| + macro layer | +1 (or 0 with ALU noise) | ~20-100 | estimate < 0.2 ms |
| Histogram-preserving, 3 maps | 12 | similar | not estimated (not chosen) |

How the estimate was made: 6 extra fetches × 2.1 M fragments ≈ 13 M fetches, at 2-16 bilinear taps each (trilinear to 8× anisotropic at grazing angles), against a texture rate of roughly 200 Gtexel/s for the RTX 3060 (spec figure **from memory**), gives about 0.1-1 ms. Doubled for poorer cache locality, since the three tiles read far-apart texels. ALU is negligible next to that. Surfaces that are not hex-tiled pay nothing.

Against the line: 50 ms a frame. Measured on this machine: steady frames of 10-15 ms (40-room house, WebGPU, Bounced light On, DECISIONS v36 Q27); traced glass filling the frame about 27 ms GPU, p95 35 ms (DECISIONS v32); edit refresh with Bounced light at about 22 FPS (DECISIONS v29 ship decisions). At 2 MP, hex-tiling fits inside all of these. At the canvas's highest dpr (1.75, `Scene.tsx:63`; a full-HD window is then about 6.4 MP) the estimate becomes roughly 1-6 ms. That still fits steady frames and traced glass, but not the edit refresh, which has about 4.5 ms of room at 22 FPS. If the measurement lands high, the levers are: hex-tile only the colour and normal maps (6 fetches, not 9), or skip the third tile where its weight is near zero, as `three-hex-tiling` does with `lookupSkipThreshold` (summary).

**What would prove it wrong:** a measurement on the 40-room house and on a street scene filled with asphalt at a low, grazing camera (the worst anisotropy), WebGL and WebGPU, Bounced light On and Off, against the same scene without hex-tiling. Use the v33 method (GPU time per frame, p95, pipeline count, 0 errors).

## Spike results (v47, 2026-12-21)

Built on the local branch `v47-spike`: `src/features/textures/hexTile.ts`, TSL only (WebGPU), behind `?hex` in the address. The street's asphalt is hex-tiled with turns on; every catalog texture with shifts only (rotStrength 0). Settings as the paper: γ 7, β 0.6, contrast r 0.75 for colour and roughness, 0.5 for normals; three's arithmetic hash (`mxHextileHash`). Normals are blended as derivatives and turned back per tile.

The scene: a test house (not one of the user's) with a street on one side, walls in `red_brick` (1.4 m copies), the floors in `wood_floor_deck` (1.8 m); New look; sun at day 83, 16:15 (about 21° up); 1200×800 at dpr 1.5. Poses: `street-tex.html`'s two (13 m up and 22 m back across the road; standing in the road at 2.2 m) moved onto the app's street, plus down the road at eye height, straight down from 30 m, the brick wall front-on, and two bare floors (an 8 m bar and a 3.4 m stem) from above and from 0.9 m. Pictures (plain beside hex-tiled, and 2× crops) are kept outside the repo.

- **Asphalt: the repeat goes.** Plain tiling shows `asphalt_04`'s 4 m copies as two rows of the same marks from above, and faintly in the overview. Hex-tiled shows no grid at any pose; from above it reads instead as an even mottling of patches about a metre across.
- **Brick: hex-tiling breaks the courses** (my recommendation: brick stays plain; the user's verdict pending). Plain tiling shows the repeat too (dark brick patches and darker upright bands every 1.4 m). Hex-tiled with shifts only makes the mortar lines go wavy and step at the tile borders (2× crop). As reasoned above, a regular grid does not survive the blend.
- **Boards: hex-tiling breaks them up** (my recommendation: boards stay plain; the user's verdict pending). Plain boards run straight, with their 1.8 m repeat of knots and plank ends visible from above; hex-tiled, they break into short jagged pieces that no longer read as boards, plainest from 0.9 m.
- **Mean drift: none that matters.** On screen, the asphalt's mean moved -0.4 to -0.6 of 255, the brick and the deck within 0.3; the asphalt's spread went from 6.5 to 6.3. Bounced light's stored means stay true.
- **Cost: not measured; no slowdown seen.** Whole frames (render, then the queue done; median of 80) took 5.0-5.8 ms whatever was on screen, hex-tiled or plain, so that figure is the method's floor, not the GPU time. Switching the asphalt's nodes off and on in one session moved nothing beyond it. A real figure needs GPU timestamps, and the research's worst case (dpr 1.75, an edit refresh with Bounced light) was not run, so Q7's fallback (colour and normal only) stays open.
- **Normals with turns:** no per-tile lighting jumps seen at these poses under the 21° sun. Not a dedicated test (check 3 below stands).
- **Found: the shadow pass reads colorNode.** three builds a shadow's alpha from `material.colorNode.a` on its own shadow material (`Renderer._getShadowNodes`), where references to the material's maps and colour do not exist. The first try threw inside the render loop and left the canvas blank, with no WebGPU validation error. The spike gives the shadow pass plain white (`unlessShadow`); the build needs the same guard.
- **Not done in the spike:** WebGL (the GLSL twin) and parity; the category rule; other stochastic catalog textures (concrete, plaster, grass, gravel); the macro layer.

## Build results (v47, 2026-12-21)

- **Erratum: the spike's lattice was sheared** (and the first build inherited it). Its skew was the transpose of what the centre computation undoes, so tiles were not regular hexagons (neighbour spacing 0.25-0.32 instead of 0.289) and each turned about a point up to 30 texture copies away. The build's reviewer found it; fixed in v47 (SPEC v47 "As built"). The spike's conclusions (the asphalt's grid goes, brick and boards break) do not depend on the shape of the tiles.
- **Parity (check 2): done.** Band-passed pictures from the two renderers correlate at r 0.87-0.93; a picture moved a few pixels gives 0.05 or less.
- **Cost (check 5): WebGL measured, WebGPU not.** RTX 3060, 2100x1400 (1200x800 at dpr 1.75, 2.9 MP), asphalt filling the frame: hex tiling 0.98 ms per full-screen pass, plain with the variation 0.44, three's plain 0.28, so hex adds about 0.54 ms, inside the estimate above; at the 6.4 MP worst case that scales to about 1.2 ms. With GLSL arrays hex added about 1.5 ms; the shipped shader has none. WebGPU's per-pass timestamps were too noisy to read (2.7-7.9 ms for the same work).
- **The category rule (check 6):** 274 of 885 ids start on. A sheet of six borderline ids found two the rule gets wrong (`concrete_wall_001`, whose board lines the tags do not mention; `plaster_stone_wall_01`, caught by the `stone_wall` id pattern though it is plaster with a few stones). Both are now in the hand lists (the user's yes, 2026-12-21).
- **Mean drift (check 4):** the variation's noise averages 1 within 0.005 (its JS twin in `hexGL.test.ts`), and the deck's mean colour on the two renderers agrees within 0.001 in linear colour.

## Checks before building (the spike did 1 and 4; 3 looked at; 5 not resolved)

1. A spike on the v45 street patch (`proto-houses/street-tex.html`, untracked in this checkout, not on any branch): `asphalt_04` hex-tiled against plain, pictures at the poses the user judged, and whether the 3 m cracks still read as a repeat. Include one brick and one board texture with rotation off, to settle the structured-texture exclusion with pictures rather than reasoning.
2. Parity: WebGL and WebGPU pictures of the same hex-tiled surface match within a few levels (same hash, same tiles).
3. Normals: a lit hex-tiled plane under a low sun shows no per-tile lighting jumps with rotation on (the counter-rotation works), and the mean normal still has no tilt.
4. Mean drift per stochastic id, as above.
5. GPU cost, as above.
6. The category rule: list which of the 885 ids it marks stochastic and look at the borderline categories (`rock`, `cobblestone`, `plaster-concrete` with panel joints, `wood`).

## Unverified, in one place

- Every millisecond figure for hex-tiling and the macro layer is an estimate; the RTX 3060 texture rate is from memory.
- The Heitz and Neyret paper body; Deliot and Heitz; Quilez; GPU Gems; `three-hex-tiling`; the MaterialX spec defaults; the hextile-demo README; Epic's detail-texture page: all from summaries or abstracts, not read by me.
- Whether three's TSL builds three samples from one reference node in three contexts (use distinct nodes).
- Anisotropic filtering with explicit gradients; `sin`-hash precision differences between GPUs.
- How large the mean drift is, and therefore whether Bounced light needs any change.
- Where v45 assigns the street's maps, and whether its road UVs are continuous (the branch is not merged; `hb-v42` was not opened).
- Whether any geometry builder shifts UVs by whole copies, which hex-tiling would turn into seams.
- The category-to-stochastic mapping, and the exclusion of regular-grid textures (reasoning; no source shows one).
- The macro layer: outlined only, no design or measurement.

## Sources

Papers and code (read):
- Morten S. Mikkelsen, "Practical Real-Time Hex-Tiling", JCGT 11(2), 2022, 77-94. https://jcgt.org/published/0011/03/05/ (PDF: https://jcgt.org/published/0011/03/05/paper-lowres.pdf)
- Brent Burley, "On Histogram-preserving Blending for Randomized Texture Tiling", JCGT 8(4), 2019, 31-53. https://jcgt.org/published/0008/04/02/
- three.js r187 in `node_modules/three`: `examples/jsm/loaders/materialx/MaterialXHextile.js`, `compile/MaterialXCompileRegistry.js`, `MaterialXNodeInterfaceRegistry.js`; `src/nodes/accessors/TextureNode.js`, `ReferenceNode.js`, `MaterialNode.js`; `src/nodes/display/NormalMapNode.js`; `src/materials/nodes/NodeMaterial.js`, `MeshStandardNodeMaterial.js`; `src/renderers/common/nodes/NodeLibrary.js`; `src/renderers/WebGLRenderer.js`; `src/renderers/webgl/WebGLProgram.js`; `src/renderers/shaders/ShaderChunk/{map_fragment,roughnessmap_fragment,normal_fragment_begin,normal_fragment_maps,normalmap_pars_fragment}.glsl.js`; `examples/jsm/tsl/WebGLNodesHandler.js`.

Read as summaries or abstracts only:
- Eric Heitz and Fabrice Neyret, "High-Performance By-Example Noise using a Histogram-Preserving Blending Operator", Proc. ACM CGIT 1(2), 2018, DOI 10.1145/3233304. https://eheitzresearch.wordpress.com/722-2/ , https://hal.science/hal-01824773
- Thomas Deliot and Eric Heitz, "Procedural Stochastic Textures by Tiling and Blending", GPU Zen 2, 2019. https://eheitzresearch.wordpress.com/738-2/
- Mikkelsen's demo code: https://github.com/mmikk/hextile-demo (`hextiling.h` read by the helper)
- Inigo Quilez, "texture repetition". https://iquilezles.org/articles/texturerepetition/
- John Glanville, "Texture Bombing", GPU Gems ch. 20. https://developer.nvidia.com/gpugems/gpugems/part-iii-materials/chapter-20-texture-bombing
- MaterialX standard nodes (`hextiledimage`): https://github.com/AcademySoftwareFoundation/MaterialX/blob/main/documents/Specification/MaterialX.StandardNodes.md ; `libraries/stdlib/genglsl/lib/mx_hextile.glsl`
- `three-hex-tiling`: https://github.com/Ameobea/three-hex-tiling ; https://discourse.threejs.org/t/three-hex-tiling-infinite-non-repeating-seamless-texture-tiling-for-three-js/58251
- Epic, "Adding Detail Textures": https://dev.epicgames.com/documentation/en-us/unreal-engine/adding-detail-textures-to-unreal-engine-materials
