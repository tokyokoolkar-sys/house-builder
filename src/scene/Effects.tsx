import { useFrame, useThree } from '@react-three/fiber'
import { DepthOfField, EffectComposer, N8AO, Noise, Outline, ToneMapping } from '@react-three/postprocessing'
import { BlendFunction, EffectPass, KernelSize, ToneMappingMode, type DepthOfFieldEffect, type EffectComposer as Composer, type NoiseEffect, type OutlineEffect } from 'postprocessing'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { MathUtils, Vector3 } from 'three'
import { useAtmosphere } from '../core/atmosphere'
import { useLook } from '../core/look'
import { useUI } from '../core/ui'
import { GlowEffect, HazeEffect } from './atmosphere/atmosphereGL'
import { useHaze } from './atmosphere/haze'
import { HoverTracker } from './highlight/HoverTracker'
import { OutlineSelection } from './highlight/OutlineSelection'
import { GRAIN, occlusionAt } from './occlusion'
import { grainNow } from './rest'

const LOT_CENTRE = new Vector3()
/** Passing a target switches autofocus on; the live point is copied in each frame. */
const INITIAL_TARGET: [number, number, number] = [0, 0, 0]
/** how quickly focus follows the cursor, per second */
const FOCUS_RATE = 10
/** blur is full this far from focus, as a fraction of the camera distance */
const FOCUS_RANGE_RATIO = 0.3
/** the hovered object's glow: COLOR_POP, lighter */
const HOVER_COLOR = '#f0a985'
/** the selected object's edge: a thin white line (SPEC v9 Q3) */
const SELECTED_COLOR = '#ffffff'
/** hidden edges: the same hues, dimmer, so a covered object still shows where it is */
const HIDDEN_COLOR = '#9a5a40'
const HIDDEN_HOVER_COLOR = '#b08d7c'

/** v50: N8AO's intensity for a strength of 1, matched by eye to what WebGPU draws */
const OCCLUSION_INTENSITY = 1.75

interface OcclusionPass {
  autoDetectTransparency: boolean
  configuration: { transparencyAware: boolean }
  depthMipAtlas?: { target: { dispose: () => void } | null }
}

/**
 * What N8AO's pass is told on top of its props: it would draw every see-through thing twice more, to little effect here.
 * And what it leaves behind when the composer is built anew: its largest texture, which nothing of its own frees.
 */
function plainOcclusion(pass: OcclusionPass | null): (() => void) | undefined {
  if (!pass) return
  pass.autoDetectTransparency = false
  pass.configuration.transparencyAware = false
  return () => pass.depthMipAtlas?.target?.dispose()
}

/** v51: the haze and the glow (EffectsGPU.tsx has WebGPU's), null while Atmosphere is off. */
function useAtmosphereEffects(on: boolean, blurred: boolean) {
  const camera = useThree((s) => s.camera)
  const haze = useHaze()
  const effects = useMemo(() => {
    if (!on) return null
    const glow = new GlowEffect()
    const fog = new HazeEffect(glow, camera)
    // The blur reads the picture as the pass before left it, so the haze is a pass of its own before it.
    return { fog, first: blurred ? new EffectPass(camera, fog) : fog, glow }
  }, [on, blurred, camera])
  useEffect(
    () => () => {
      effects?.first.dispose()
      effects?.glow.dispose()
    },
    [effects],
  )
  useLayoutEffect(() => effects?.fog.set(haze), [effects, haze])
  return effects
}

export function Effects() {
  const look = useLook()
  const occlusion = occlusionAt(useUI((s) => s.cameraMode === 'walk'))
  const focusBlur = useUI((s) => s.focusBlur)
  const blurStrength = useUI((s) => s.blurStrength)
  const air = useAtmosphereEffects(useAtmosphere() === 'on' && look === 'new', focusBlur)
  const depthOfField = useRef<DepthOfFieldEffect>(null)
  const composer = useRef<Composer>(null)
  const grain = useRef<NoiseEffect>(null)
  const focus = useRef(new Vector3())
  // State, not refs: a rebuilt composer brings new effects, which need their meshes again.
  const [strong, setStrong] = useState<OutlineEffect | null>(null)
  const [soft, setSoft] = useState<OutlineEffect | null>(null)

  useFrame(({ camera }, delta) => {
    const goal = useUI.getState().pointerWorld ?? LOT_CENTRE
    focus.current.lerp(goal, 1 - Math.exp(-FOCUS_RATE * delta))
    // The film grain, held while the page rests (rest.ts): the passes' time is what changes it.
    const film = grainNow(delta)
    if (grain.current) grain.current.blendMode.opacity.value = GRAIN[look] * film.share
    for (const pass of composer.current?.passes ?? []) if ('timeScale' in pass) pass.timeScale = film.delta === 0 ? 0 : 1
    const effect = depthOfField.current
    if (!effect?.target) return
    effect.target.copy(focus.current)
    // Scaling with distance keeps the miniature look at every zoom level.
    const distance = camera.position.distanceTo(focus.current)
    effect.cocMaterial.focusRange = MathUtils.clamp(distance * FOCUS_RANGE_RATIO, 3, 14)
  })

  return (
    <>
      <HoverTracker />
      <OutlineSelection strong={strong} soft={soft} />
      {/* Keyed so the toggle, and the look (v50), build a fresh composer. Removing DepthOfField from a live one
          also deletes the depth texture the render pass still draws into, and the view freezes. */}
      {/* autoClear off is what the outline effect asks for; the render pass clears for itself. */}
      <EffectComposer ref={composer} key={`${look} ${focusBlur ? 'blur' : 'sharp'} ${air ? 'air' : ''}`} multisampling={4} autoClear={false}>
        {/* v50: soft darkening where surfaces meet, in New only; occlusionGPU.ts is the same for WebGPU. */}
        {look === 'new' ? (
          <N8AO
            ref={plainOcclusion as never}
            aoRadius={occlusion.radius}
            intensity={occlusion.strength * OCCLUSION_INTENSITY}
            aoSamples={16}
            denoiseSamples={8}
            halfRes
          />
        ) : (
          <></>
        )}
        {air ? <primitive object={air.first} /> : <></>}
        {focusBlur ? (
          <DepthOfField ref={depthOfField} target={INITIAL_TARGET} bokehScale={blurStrength} resolutionScale={0.5} />
        ) : (
          <></>
        )}
        {air ? <primitive object={air.glow} /> : <></>}
        {/* The composer switches renderer tone mapping off, so apply it here. */}
        <ToneMapping mode={ToneMappingMode.NEUTRAL} />
        {/* After tone mapping, so the glow keeps its hue. Both stay mounted, empty or not.
            Screen blending: alpha blending squares the soft edge (colour and alpha are both scaled by it),
            which left no visible line at all in the browser. The hover edge is soft, so its strength is set high;
            the selected edge is white and low, to read as a thin line (SPEC v9 Q3). */}
        <Outline
          ref={setSoft}
          selectionLayer={11}
          blendFunction={BlendFunction.SCREEN}
          visibleEdgeColor={HOVER_COLOR}
          hiddenEdgeColor={HIDDEN_HOVER_COLOR}
          edgeStrength={5}
          kernelSize={KernelSize.VERY_SMALL}
          blur
        />
        <Outline
          ref={setStrong}
          selectionLayer={10}
          blendFunction={BlendFunction.SCREEN}
          visibleEdgeColor={SELECTED_COLOR}
          hiddenEdgeColor={HIDDEN_COLOR}
          edgeStrength={3}
          kernelSize={KernelSize.SMALL}
          blur
        />
        <Noise ref={grain} blendFunction={BlendFunction.SOFT_LIGHT} opacity={GRAIN[look]} />
      </EffectComposer>
    </>
  )
}
