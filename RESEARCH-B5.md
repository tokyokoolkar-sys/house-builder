# RESEARCH-B5: indirect light and caustics for the browser house app

Date: 2026-12-13. Scope: pick ONE indirect-light method, ONE caustics method, and a WebGL fallback. Every claim has a URL. "Unverified" means I did not open the source or could not read it. Where a number comes from a paper, it is the paper's hardware, not ours.

## 1. What three.js r187 already ships (checked in the repo)

I fetched files at the `r187` tag and on `dev`. Files fetched at r187 returned content, so they exist there. Anything I only read on `dev` is marked.

- **SSGI node.** `examples/jsm/tsl/display/SSGINode.js`. It is a TSL post-process (WebGPURenderer only). It outputs AO and GI. Cost is `sliceCount x stepCount x 2` samples per pixel. It wants TRAA temporal filtering or a denoise pass, and it traces the previous frame's colour. Source: https://raw.githubusercontent.com/mrdoob/three.js/r187/examples/jsm/tsl/display/SSGINode.js (defaults and limits read on `dev`: https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/jsm/tsl/display/SSGINode.js). Setup example: https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/webgpu_postprocessing_ssgi.html
- **Light probe grids.** `examples/jsm/lighting/LightProbeGrid.js` (WebGPU) and `LightProbeGridWebGL.js` (WebGL; both listed as examples in the r187 `files.json`: https://raw.githubusercontent.com/mrdoob/three.js/r187/examples/files.json). Each is a `Light` holding a 3D grid of L2 spherical-harmonic probes. A bake renders a small cubemap per probe, projects it to SH on the GPU, and writes a 3D texture, with no CPU readback. Bounces are extra passes. `start`/`count` bake a range of probes, but extra bounces need the whole grid. There is no leak handling beyond atlas padding. The WebGL class assumes a static scene. Sources: https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/jsm/lighting/LightProbeGrid.js and https://raw.githubusercontent.com/mrdoob/three.js/r187/examples/jsm/lighting/LightProbeGridWebGL.js.
- **Probe examples.** The WebGL Sponza example uses stock materials with no extra wiring: the app only adds the grid to the scene and calls `bake(...)` with 4 probes per frame; any sun or bounce change restarts the bake (https://raw.githubusercontent.com/mrdoob/three.js/r187/examples/webgl_lightprobes_sponza.html). The WebGPU Sponza example is 24x14x12 probes and restarts on a sun change too; no bake time is stated in either (https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/webgpu_lightprobes_sponza.html).
- **VXGI.** `webgpu_vxgi.html`: voxel cone tracing, a 64-voxel grid argument, 2 to 8 cones, TRAA for noise. WebGPU only. It needs no BVH, but I did not read the node source, so voxel refresh cost after an edit and leak behaviour are unverified. https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/webgpu_vxgi.html
- **Compute.** three ships many `webgpu_compute_*` examples (particles, sort, texture, 3D texture, reduce), so compute dispatch from TSL is supported (list in `files.json`).
- **Ray-traced lightmap baking.** `webgpu_lightmap_baking.html`: progressive radiosity with rays through a `three-mesh-bvh` BVH, target 512 rays per texel, optional denoise, UV atlas needed. A bake tool, not a runtime GI. https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/webgpu_lightmap_baking.html
- **Caustics.** `webgpu_caustics.html` is a fake. A spot light's half-float shadow map is overwritten by a refraction-offset sample of a caustic texture, with three channel offsets for dispersion. It runs every frame, but the pattern is a hand-tuned image, not computed from the glass shape. https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/webgpu_caustics.html
- **No built-in ray query or BVH in three's core.** The examples list has no `bvh` or `raytrac` entry in the WebGPU set; the path tracer example uses the `three-gpu-pathtracer` library. List: https://raw.githubusercontent.com/mrdoob/three.js/dev/examples/files.json. The display folder has `GTAONode`, `SSAONode`, `SSGINode`, `TRAANode`, `DenoiseNode`, `RecurrentDenoiseNode`: https://api.github.com/repos/mrdoob/three.js/contents/examples/jsm/tsl/display

r187 was the latest release on https://github.com/mrdoob/three.js/releases. Most example HTML above was read on `dev`, which may be newer.

## 2. Ray tracing in the browser

- **WebGPU has no ray tracing in the spec yet.** The gpuweb "Ray Tracing extension" issue (#535) is still open. Separate proposals now exist for ray queries (#11055, PR #11056) and acceleration structures (#11053, PR #11054). The WGSL group accepted the ray-query proposal as a proposal, not a shipped feature. Sources: https://github.com/gpuweb/gpuweb/issues/535 and https://github.com/gpuweb/gpuweb/issues/11056. A 2023 comment there said "no less than 1-2 years"; no date has been given since. So rays run in compute shaders over a software BVH, as the brief assumed.
- **three-mesh-bvh** (gkjohnson) builds and queries BVHs on the CPU, with worker builds. Its README claims 500 rays against an 80k-triangle model at 60 fps, with no hardware given. A `refit` exists for vertex changes, but the tree is not dynamic for topology: a changed mesh needs a new tree. https://raw.githubusercontent.com/gkjohnson/three-mesh-bvh/master/README.md
- **three-mesh-bvh WebGPU/TSL API** (needs three r185 or newer, marked unstable): `BVHComputeData` packs a TLAS plus a BLAS per geometry into storage buffers. TSL functions give `raycastFirstHit` and `raycastAnyHit`. `updateTransforms()` refits when only transforms change; `update()` repacks when geometry changes. No GPU-side BVH build is described. https://raw.githubusercontent.com/gkjohnson/three-mesh-bvh/master/WEBGPU_API.md
- **three-gpu-pathtracer** is a progressive path tracer on this stack. Its README says it needs WebGPU, is "not yet stable", and gives no benchmarks. It does not claim real-time use, GI probes, glass or caustics. https://raw.githubusercontent.com/gkjohnson/three-gpu-pathtracer/main/README.md

Consequence: a ray-based method costs us (a) a BVH rebuild after each edit, (b) compute shader rays in software, (c) no WebGL path at all. No timing for BVH build on 50k triangles was found. Treat it as unmeasured and test it first.

## 3. Indirect light methods

### 3.1 DDGI (Majercik et al., JCGT 2019)
Source: https://research.nvidia.com/publication/2019-05_dynamic-diffuse-global-illumination-ray-traced-irradiance-fields (paper PDF read via https://jcgt.org/published/0008/02/01/paper-lowres.pdf).

- **How it works.** A uniform 3D grid of probes. Each frame every probe shoots a fixed number of rays, shades the hits, and blends the result into an 8x8 irradiance map and a 16x16 distance/distance-squared map (octahedral). Blending uses a hysteresis weight. Shading looks up probes with a Chebyshev-style visibility test.
- **Cost (paper, RTX 2080 Ti, 1920x1080).** 32x8x32 probes (8192), 64 rays per probe (about 524k rays/frame). Indirect pipeline total 2.6 ms in Table 2: ray cast 0.8, ray shade 0.4, probe update 0.7, probe sampling for the image 0.5. Ray throughput was about 1.5 to 1.65 Grays/s. The Figure 1 caption says 6 ms/frame and the text says 7 ms for "our contributions" (Table 2 adds 2.4 ms of glossy), so the exact figure varies by what is counted. The cost is ray count (probes x rays) plus a per-pixel probe lookup, not geometry size. Hysteresis was set between 0.85 and 0.98.
- **Needs.** Rays plus a BVH, probe textures with temporal history, and shadow-mapped direct light to shade ray hits. In the browser this means WebGPU compute with a software BVH. The paper credits OptiX and mentions the Vulkan and DXR APIs, so its rays were probably hardware-assisted; I did not confirm which path produced Table 1. My arithmetic: if a software compute BVH reaches 100 Mrays/s (a guess, not measured), 524k rays costs about 5 ms. A house needs far fewer probes than a temple; 2,400 probes (20x6x20 m at 1 m) at 64 rays is about 150k rays.
- **Failures.** Leaks are reduced, not removed, by the visibility test; thin walls and coarse grids still leak at low probe density (the paper says modest density fixes subtle leaks). Indirect light lags because bounces seed from the previous frame, so light "flows" in and out after a big change (paper section on temporal blending). Probes inside walls need handling.
- **Edit and sun.** This is its best case: it is built for dynamic geometry and lights. After an edit you refresh the BVH, then probes converge over several frames (rate set by hysteresis; a faster edit-time setting is possible, untested). A moving sun changes direct light only; probes follow within a few frames.
- **Fit: best match for goals, WebGPU only.** Colour bleeding and bounced sunlight through windows are both diffuse indirect light, which is what it gives. It does not do caustics.

### 3.2 SVGF (Schied et al., HPG 2017)
Source: https://research.nvidia.com/labs/rtr/publication/schied2017spatiotemporal (abstract only; the KIT preprint was over the fetch size limit, so the rest is unverified). It is a denoiser, not a GI method: it filters 1-sample-per-pixel path-traced images with temporal accumulation and variance-guided wavelet filters. Abstract claim: about 10 ms at 1080p "on modern graphics hardware" (their number). It needs a path tracer producing noisy GI. Failure modes (ghosting under motion, over-blur) are my general knowledge, unverified here. Fit: no, only useful if we later pick per-pixel path tracing. Three ships `TRAANode`, `DenoiseNode` and `RecurrentDenoiseNode` for that role.

### 3.3 ReSTIR GI (Ouyang et al., HPG 2021)
Source: https://research.nvidia.com/publication/2021-06_restir-gi-path-resampling-real-time-path-tracing (abstract level only; the PDF was not read). Per-pixel path resampling in screen space, reusing paths across pixels and frames. The authors report MSE gains of roughly 9x to 166x over plain path tracing at 1 sample per pixel, with a denoiser on top. It needs a per-pixel ray tracer, reservoir buffers and temporal history, so it costs rays for every pixel at 2560x1440 (my reasoning). Weak points (from a forum summary, unverified): instability in detailed scenes, glossy surfaces, no caustics. Fit: no.

### 3.4 Lumen (Epic, SIGGRAPH 2022 Advances course)
Sources: slides https://advances.realtimerendering.com/s2022/SIGGRAPH2022-Advances-Lumen-Wright%20et%20al.pdf (over the size limit, not read) and the Epic blog https://www.unrealengine.com/tech-blog/unreal-engine-5-goes-all-in-on-dynamic-global-illumination-with-lumen (returned 403, not read). Everything here is from a web-search summary of those pages: a surface cache, a screen-space radiance cache, software tracing in mesh distance fields by default, optional hardware RT. Frame costs, leaks and lag: not verified. Fit: no, it is a stack of systems built for a full engine. The reusable idea (cache lighting, trace few rays) is already DDGI.

### 3.5 Radiance cascades (Sannikov; Osborne and Sannikov 2024)
Sources: https://github.com/Raikiri/RadianceCascadesPaper (Sannikov's own never-published paper; I saw only the repo page, not the text) and https://arxiv.org/pdf/2408.14425 (an astrophysics paper by Osborne and Sannikov, read in part). Idea (my paraphrase): near light needs high spatial but low angular resolution, far light needs the reverse, so several cascades of probes with growing spacing and ray-interval ranges are merged. Cost scales with the sum over cascades, not with a huge angular count. The game 3D versions (memory, cost, quality) are not covered by what I read: unverified. Needs compute and a way to trace short intervals; in 2D it is very cheap, in 3D it is still research-grade to me. Fit: watch, do not build now.

### 3.6 Screen-space GI (three's `SSGINode`)
Samples per pixel are sliceCount x stepCount x 2; at 2560x1440 with the 1 and 12 defaults that is about 88M depth samples per frame (my arithmetic). No BVH or probes; it needs TRAA with velocity and previous-frame colour. As a screen-space method it cannot see off-screen surfaces, so bounce from a wall behind the camera is missing (general property, not tested here); TRAA ghosting is noted in the code. Backend: the node's only backend check is a WebGPU feature test (`rg11b10ufloat-renderable`), which hints it may also run on the WebGL2 backend of `WebGPURenderer`, but I did not verify that. Edits and sun: no precompute, so both are free. Fit: cheap contact-bleed polish on WebGPU, not enough alone for bounced sunlight.

### 3.7 Baked light probes / lightmaps (three's `LightProbeGrid` and `LightProbeGridWebGL`)
Runtime cost is small (a 3D texture lookup of SH coefficients, in three's own light path). The cost is the bake: 6 cubemap faces x probes x bounces, plus SH projection; both Sponza examples restart a full re-bake on any sun change, and bake time on our hardware is unmeasured. Leaks: no visibility term, so walls between probes can leak light across rooms; the main weakness for a house. A mitigation I have not tested: one small grid per room, using `priority` where grids overlap. Fit: the WebGL fallback and a valid first milestone, since it ships in the WebGL r187 examples with stock materials.

Lightmap baking (`webgpu_lightmap_baking`) needs a UV atlas and a progressive bake; poor fit for edits.

## 4. Comparison

| Method | Per-frame cost | Needs | Edits | Moving sun | Failure | WebGL | Verdict |
|---|---|---|---|---|---|---|---|
| DDGI | 2.6 ms paper (2080 Ti, 8192 probes, 64 rays); ours unknown | Compute, BVH, probe textures | BVH refresh, then converge | Follows in a few frames | Lag, residual leaks | No | Pick |
| SVGF | about 10 ms paper (1080p) | Noisy GI input | n/a | n/a | Ghost, blur | No | Skip |
| ReSTIR GI | Per-pixel rays | Per-pixel RT, reservoirs | Not verified | Not verified | Instability (unverified) | No | Skip |
| Lumen | Not verified | Whole stack | Not verified | Not verified | Not verified | No | Skip |
| Radiance cascades | Not verified in 3D | Compute | Not verified | Not verified | Not verified | No | Watch |
| SSGI | About 88M samples (our arithmetic) | TRAA, velocity | Free | Free | Off-screen blind | Unverified (TSL) | Optional add-on |
| Baked probes | About 0 at runtime; bake cost | Probe bake | Rebake | Rebake | Leaks | Yes (r187 example) | WebGL fallback |

## 5. Caustics

### 5.1 Caustic mapping (image space)
Sources: Wyman and Davis, I3D 2006, DOI 10.1145/1111411.1111439 (citation record only, https://api.crossref.org/works/10.1145%2F1111411.1111439; I could not find a readable copy, so its details are unverified). Wyman and Nichols, "Adaptive Caustic Maps Using Deferred Shading", CGF 2009 (record only: https://diglib.eg.org/handle/10.2312/CGF.v28i2pp309-318). What I actually read is the related paper by Shah, Konttinen and Pattanaik, "Caustics Mapping" (IEEE TVCG), which builds on Wyman's double-surface refraction: https://faculty.digipen.edu/~gherron/references/References/LightEffects/Caustics/Caustics-Mapping.pdf.
- **How.** Like a shadow map from the light. Refract each light-facing glass point, estimate where the ray hits the receiver using the light's position buffer, splat a point of light there, then render that texture onto the floor.
- **Cost (paper, GeForce 7800, DX9).** 245 fps for a sphere, 200 fps for the bunny, 42 fps when the caustic filled the map. It is fill-rate bound.
- **Needs.** Shadow-map-like passes with vertex texture fetch and point sprites, all of which WebGL2 has; I did not test it there.
- **Fails.** Aliased gaps between splats (needs about 128x128 grid or Gaussian splats), single refraction event or double-surface approximations, receivers outside the light frustum, no volumetric caustics. Caustic brightness depends on a per-vertex flux weight.
- **Edits and sun.** Fully dynamic. But it needs a per-glass refractive grid, and the pattern from ribbed glass or glass blocks needs fine normals; whether a coarse splat grid shows the ribs is untested.

### 5.2 Photon mapping (Jensen)
Reference only. Jensen, "Global Illumination using Photon Maps", Rendering Techniques 1996: https://cseweb.ucsd.edu/~henrik/papers/photon_map/ (abstract seen via search; paper not read). Shoots photons from the light, stores them, and gathers density. Accurate and slow; the Shah paper uses it as ground truth for its comparison (figures 6 and 10). Use it offline to check our result.

### 5.3 Precomputed cookie (projected texture) per glass type and sun angle
No primary source; this is my design, so it is unverified. The ribbed or block pattern is a property of the glass type and the sun direction relative to the window. Generate a light-space texture per (glass type, window, sun direction) with caustic mapping and project it from each window, clipped by the existing sun shadow. Regenerate when the sun slider is released or the glass changes, rather than blending cached angles (cross-fading two caustic images gives double patterns, not a moved one; my reasoning). Runtime cost is one texture lookup per lit pixel, and the generator needs only the WebGL2 features listed above.

## 6. Recommendation

- **Indirect light: DDGI-style irradiance probes, traced in WebGPU compute over a `three-mesh-bvh` `BVHComputeData`.** Build probes per room-volume grid, not one global grid. It is the only method here that handles edits and a sun slider without a bake and that gives bounced sunlight and bleed. Gate it on a measured spike: BVH update after a wall move on the 40-room house (target well under 1 s) and ray throughput of our software traversal. If the BVH update is too slow, rebuild only the touched mesh's BLAS (the API has a TLAS/BLAS split; inference, unverified).
- **Caustics: a projected cookie per window, generated with image-space caustic mapping** when the glass or sun changes (not per frame). Photon mapping is the offline check. Do not ship three's `webgpu_caustics` look as truth; it is a stylised fake.
- **WebGL fallback: three's `LightProbeGridWebGL`, baked after edits end and when the sun slider is released, probes confined per room to limit leaks.** SSGI is not a safe fallback: it is a TSL node and I did not verify that it runs on the WebGL2 backend. Optional on WebGPU: add `SSGINode` for contact bleeding on top of DDGI. VXGI (no BVH) is a second WebGPU candidate I did not evaluate; DDGI wins here because it was built for dynamic geometry with a leak test, but that is a judgement, not a measurement.
- **Order of work:** (1) bake-probe fallback first, since it runs in both renderers and proves the look; (2) BVH-update and ray-throughput spike; (3) DDGI compute; (4) cookie caustics.

## 7. Uncertainty
- No timing exists here for software-BVH ray throughput, BVH update after an edit, or probe bake time on the user's GPU. All three must be measured.
- DDGI numbers are from an RTX 2080 Ti at 1080p; our canvas is 2560x1440 and per-pixel probe lookup cost grows with pixels.
- Lumen (search summary only), radiance cascades in 3D, SVGF and ReSTIR GI beyond their abstracts, Wyman and Davis, and Jensen were not read in full.
