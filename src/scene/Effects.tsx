import { useFrame } from '@react-three/fiber'
import { DepthOfField, EffectComposer, Noise, Outline, ToneMapping } from '@react-three/postprocessing'
import { BlendFunction, KernelSize, ToneMappingMode, type DepthOfFieldEffect, type OutlineEffect } from 'postprocessing'
import { useRef, useState } from 'react'
import { MathUtils, Vector3 } from 'three'
import { useUI } from '../core/ui'
import { HoverTracker } from './highlight/HoverTracker'
import { OutlineSelection } from './highlight/OutlineSelection'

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

export function Effects() {
  const focusBlur = useUI((s) => s.focusBlur)
  const blurStrength = useUI((s) => s.blurStrength)
  const depthOfField = useRef<DepthOfFieldEffect>(null)
  const focus = useRef(new Vector3())
  // State, not refs: a rebuilt composer brings new effects, which need their meshes again.
  const [strong, setStrong] = useState<OutlineEffect | null>(null)
  const [soft, setSoft] = useState<OutlineEffect | null>(null)

  useFrame(({ camera }, delta) => {
    const goal = useUI.getState().pointerWorld ?? LOT_CENTRE
    focus.current.lerp(goal, 1 - Math.exp(-FOCUS_RATE * delta))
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
      {/* Keyed so the toggle builds a fresh composer. Removing DepthOfField from a live one
          also deletes the depth texture the render pass still draws into, and the view freezes. */}
      {/* autoClear off is what the outline effect asks for; the render pass clears for itself. */}
      <EffectComposer key={focusBlur ? 'blur' : 'sharp'} multisampling={4} autoClear={false}>
        {focusBlur ? (
          <DepthOfField ref={depthOfField} target={INITIAL_TARGET} bokehScale={blurStrength} resolutionScale={0.5} />
        ) : (
          <></>
        )}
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
        <Noise blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.4} />
      </EffectComposer>
    </>
  )
}
