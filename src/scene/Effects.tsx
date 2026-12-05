import { useFrame } from '@react-three/fiber'
import { DepthOfField, EffectComposer, Noise, ToneMapping } from '@react-three/postprocessing'
import { BlendFunction, ToneMappingMode, type DepthOfFieldEffect } from 'postprocessing'
import { useRef } from 'react'
import { MathUtils, Vector3 } from 'three'
import { useUI } from '../core/ui'

const LOT_CENTRE = new Vector3()
/** Passing a target switches autofocus on; the live point is copied in each frame. */
const INITIAL_TARGET: [number, number, number] = [0, 0, 0]
/** how quickly focus follows the cursor, per second */
const FOCUS_RATE = 10
/** blur is full this far from focus, as a fraction of the camera distance */
const FOCUS_RANGE_RATIO = 0.3

export function Effects() {
  const focusBlur = useUI((s) => s.focusBlur)
  const depthOfField = useRef<DepthOfFieldEffect>(null)
  const focus = useRef(new Vector3())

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
    // Keyed so the toggle builds a fresh composer. Removing DepthOfField from a live one
    // also deletes the depth texture the render pass still draws into, and the view freezes.
    <EffectComposer key={focusBlur ? 'blur' : 'sharp'} multisampling={4}>
      {focusBlur ? (
        <DepthOfField ref={depthOfField} target={INITIAL_TARGET} bokehScale={3.5} resolutionScale={0.5} />
      ) : (
        <></>
      )}
      {/* The composer switches renderer tone mapping off, so apply it here. */}
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <Noise blendFunction={BlendFunction.SOFT_LIGHT} opacity={0.4} />
    </EffectComposer>
  )
}
