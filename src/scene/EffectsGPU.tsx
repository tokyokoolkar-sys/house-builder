// The WebGPU trial's effects (ROADMAP B4): postprocessing is WebGL only, so this is a small stand-in made of three's
// node passes, in the same order as Effects.tsx: in New the occlusion (v50), the haze and in Walk the sun rays, which
// Effects.tsx has not (v51), depth of field, in New
// the glow of what gives light (v51), tone mapping, the outlines,
// then film grain, then the encoding to sRGB. Loaded only when WebGPU is the renderer (renderer.ts).
// Like Effects.tsx, the tone mapping leaves linear colour, and the glow and the grain are blended in linear colour;
// sRGB is encoded once, at the very end.
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Color, LinearSRGBColorSpace, MathUtils, NeutralToneMapping, NoToneMapping, SRGBColorSpace, Vector3, type Object3D, type PerspectiveCamera } from 'three'
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js'
import { dof } from 'three/examples/jsm/tsl/display/DepthOfFieldNode.js'
import { outline } from 'three/examples/jsm/tsl/display/OutlineNode.js'
import type OutlineNode from 'three/examples/jsm/tsl/display/OutlineNode.js'
import { float, pass, renderOutput, uniform, vec3, vec4 } from 'three/tsl'
import { RenderPipeline, type Node, type WebGPURenderer } from 'three/webgpu'
import { useAtmosphere } from '../core/atmosphere'
import { useLook } from '../core/look'
import { useUI } from '../core/ui'
import { sweepAfter } from './afterCompile'
import { GLOW, GLOW_MOST } from './atmosphere/glow'
import { useHaze } from './atmosphere/haze'
import { HAZE, hazed } from './atmosphere/hazeGPU'
import { softLightGrain } from './grainGPU'
import { HoverTracker } from './highlight/HoverTracker'
import { drawWithOutline, OUTLINE_SHOWN, outlinesAgain, outlinesReplaced } from './highlight/outlineAhead'
import { overOnly } from './highlight/outlineOver'
import { OutlineSelection, type OutlineTarget } from './highlight/OutlineSelection'
import { GRAIN } from './occlusion'
import { occlusionNode } from './occlusionGPU'
import { setPreparing } from './preparing'
import { sunRays } from './rays/raysGPU'
import { useRayStrength } from './rays/sunlit'
import { grainNow, useRest } from './rest'

// The same values as Effects.tsx, kept apart so the WebGL file stays as it is.
const LOT_CENTRE = new Vector3()
const FOCUS_RATE = 10
const FOCUS_RANGE_RATIO = 0.3
const HOVER_COLOR = '#f0a985'
const SELECTED_COLOR = '#ffffff'
const HIDDEN_COLOR = '#9a5a40'
const HIDDEN_HOVER_COLOR = '#b08d7c'
/** The notice gives way after this long even if the compile never reports back. */
const PREPARING_LIMIT_MS = 30_000
/** the blur's focus, set each frame; one set, as there is one canvas */
const FOCUS = { distance: uniform(10), range: uniform(5), bokeh: uniform(1) }
/** the film grain's strength and its own time, held while the page rests (rest.ts) */
const FILM = { strength: uniform(0), time: uniform(0) }

/** Effects.tsx's OutlineEffect asks for a selection; the node takes a plain list of objects. */
function outlineTarget(node: OutlineNode): OutlineTarget {
  return {
    selection: {
      set: (objects: Object3D[]) => void (node.selectedObjects = [...objects]),
      clear: () => void (node.selectedObjects = []),
    },
  }
}

export function EffectsGPU() {
  const gl = useThree((s) => s.gl) as unknown as WebGPURenderer
  const scene = useThree((s) => s.scene)
  const camera = useThree((s) => s.camera)
  const look = useLook()
  const atmosphere = useAtmosphere() === 'on' && look === 'new'
  const haze = useHaze()
  const sunlight = useRayStrength()
  const walking = useUI((s) => s.cameraMode === 'walk')
  const focusBlur = useUI((s) => s.focusBlur)
  const blurStrength = useUI((s) => s.blurStrength)
  const focus = useRef(new Vector3())

  const outlines = useMemo(
    () => ({
      soft: overOnly(outline(scene, camera, { edgeThickness: uniform(1), edgeGlow: uniform(0) })),
      strong: overOnly(outline(scene, camera, { edgeThickness: uniform(1), edgeGlow: uniform(0) })),
    }),
    [scene, camera],
  )
  useEffect(
    () => () => {
      outlines.soft.dispose()
      outlines.strong.dispose()
    },
    [outlines],
  )
  // Each is drawn once unseen before it is needed (outlineAhead.ts): with the first pictures, which wait for shaders as
  // it is, and as the page comes to rest, when nothing moves, for what has changed since. Those of another camera wait
  // for that rest.
  const [first] = useState(outlines)
  useEffect(() => {
    if (outlines === first) outlinesAgain()
    else outlinesReplaced()
    return useRest.subscribe(({ resting }) => resting && outlinesAgain())
  }, [outlines, first])
  const targets = useMemo(() => ({ soft: outlineTarget(outlines.soft), strong: outlineTarget(outlines.strong) }), [outlines])

  // Rebuilt when the blur or the look is switched, as Effects.tsx rebuilds its composer.
  const pipeline = useMemo(() => {
    // Four samples, as the WebGL composer's multisampling.
    const scenePass = pass(scene, camera, { samples: 4 })
    const drawn = scenePass.getTextureNode('output')
    const occlusion =
      look === 'new' && (camera as PerspectiveCamera).isPerspectiveCamera
        ? occlusionNode(scenePass.getTextureNode('depth'), camera as PerspectiveCamera)
        : null
    const shaded = occlusion ? drawn.mul(vec4(vec3(occlusion.node), 1)) : drawn
    const far = atmosphere ? hazed(shaded, scenePass.getTextureNode('depth'), camera as PerspectiveCamera) : shaded
    // Made in Orbit too, where they cost nothing, so that Walk begins with nothing to build.
    const rays = atmosphere && (camera as PerspectiveCamera).isPerspectiveCamera ? sunRays(scenePass.getTextureNode('depth'), camera as PerspectiveCamera) : null
    const colour = rays ? vec4(far.rgb.add(rays.node), far.a) : far
    const sharp = focusBlur
      ? dof(colour, scenePass.getViewZNode(), FOCUS.distance, FOCUS.range, FOCUS.bokeh)
      : colour
    // Tone mapping here, staying linear, so the glow and the grain are blended in linear colour as in Effects.tsx
    // (blending in sRGB gives a different picture: the glow and the grain come out brighter or darker).
    // v51: only what is marked as giving light glows (atmosphere/glow.ts).
    const shine = atmosphere ? bloom(vec4(drawn.rgb.min(GLOW_MOST).mul(drawn.a.sub(1).clamp(0, 1)), 1), GLOW.strength, GLOW.radius) : null
    // The marks end here: renderOutput divides by the alpha, and what has none would come out black.
    const seen = (sharp as Node<'vec4'>).rgb
    const bright = vec4(shine ? seen.add(shine.rgb) : seen, 1)
    const toned = renderOutput(bright, NeutralToneMapping, LinearSRGBColorSpace)
    const edge = (node: OutlineNode, visible: string, hidden: string, strength: Node<'float'>) =>
      node.visibleEdge.mul(uniform(new Color(visible))).add(node.hiddenEdge.mul(uniform(new Color(hidden)))).mul(strength)
    // v57: behind the handles, which mark their rims (NO_OUTLINE): they stand on the very edges that are outlined.
    const glow = edge(outlines.soft, HOVER_COLOR, HIDDEN_HOVER_COLOR, OUTLINE_SHOWN.soft).add(edge(outlines.strong, SELECTED_COLOR, HIDDEN_COLOR, OUTLINE_SHOWN.strong)).clamp(0, 1).mul(drawn.a.min(1))
    // Screen blending, as the WebGL outlines use: a + b - a * b.
    const lit = toned.rgb.add(glow).sub(toned.rgb.mul(glow))
    // The grain is postprocessing's soft-light Noise, then the one encoding to sRGB.
    const grained = softLightGrain(lit, FILM.strength, FILM.time)
    const encoded = renderOutput(vec4(grained, float(1)), NoToneMapping, SRGBColorSpace)
    const result = new RenderPipeline(gl, encoded)
    result.outputColorTransform = false
    return { result, scenePass, occlusion, shine, rays }
  }, [gl, scene, camera, look, atmosphere, focusBlur, outlines])
  useEffect(
    () => () => {
      pipeline.result.dispose()
      pipeline.scenePass.dispose()
      pipeline.occlusion?.dispose()
      pipeline.shine?.dispose()
      pipeline.rays?.dispose()
    },
    [pipeline],
  )

  useLayoutEffect(() => pipeline.occlusion?.setWalking(walking), [pipeline, walking])
  useLayoutEffect(() => {
    HAZE.color.value.copy(haze.color)
    HAZE.density.value = haze.density
    HAZE.half.value.copy(haze.half)
  }, [haze])

  // The first draw compiles the scene's shaders: the notice shows until they are ready (Toasts). It is only ever cleared
  // here, so a camera change that runs this again does not show it again.
  useEffect(() => {
    let live = true
    const finish = () => {
      live = false
      clearTimeout(backstop)
      setPreparing(false)
    }
    const backstop = setTimeout(finish, PREPARING_LIMIT_MS)
    // Two frames first, so the house's meshes are in the scene before they are compiled.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(async () => {
        const sweep = sweepAfter(scene)
        try {
          await gl.compileAsync(scene, camera)
        } catch (error) {
          console.warn('Shader compile failed', error)
        }
        sweep()
        if (live) finish()
      })
    })
    return () => {
      cancelAnimationFrame(frame)
      finish()
    }
  }, [gl, scene, camera])

  // Priority 1 takes the render over from R3F, as the WebGL composer does.
  useFrame(({ camera }, delta) => {
    const goal = useUI.getState().pointerWorld ?? LOT_CENTRE
    focus.current.lerp(goal, 1 - Math.exp(-FOCUS_RATE * delta))
    const distance = camera.position.distanceTo(focus.current)
    FOCUS.distance.value = distance
    FOCUS.range.value = MathUtils.clamp(distance * FOCUS_RANGE_RATIO, 3, 14)
    FOCUS.bokeh.value = blurStrength
    const film = grainNow(delta)
    FILM.strength.value = GRAIN[look] * film.share
    FILM.time.value += film.delta
    pipeline.rays?.update(gl, sunlight)
    drawWithOutline(outlines, scene, camera, () => pipeline.result.render())
  }, 1)

  return (
    <>
      <HoverTracker />
      <OutlineSelection strong={targets.strong} soft={targets.soft} />
    </>
  )
}
