// v51 (SPEC v51 rule 2): lets the page rest, and wakes it (rest.ts).
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { Matrix4 } from 'three'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { RESTING_MS, still, stir, useRest } from './rest'

const INPUTS = ['pointermove', 'pointerdown', 'pointerup', 'pointercancel', 'wheel', 'keydown', 'keyup', 'dragover', 'drop', 'paste', 'resize', 'focus', 'visibilitychange'] as const

export function PageRest() {
  const get = useThree((s) => s.get)
  const seen = useRef({ at: new Matrix4(), lens: new Matrix4() })

  useEffect(() => {
    stir()
    const wake = () => stir()
    // On the window and in the capture phase, so no tool's handler can hide an input.
    for (const type of INPUTS) window.addEventListener(type, wake, { capture: true, passive: true })
    const stops = [useHouse.subscribe(wake), useUI.subscribe(wake)]
    const timer = setInterval(() => {
      if (useRest.getState().resting) get().invalidate()
    }, RESTING_MS)
    // Only from one of the two loops to the other: a canvas set aside ('never', the cell editor) stays aside.
    stops.push(
      useRest.subscribe(({ resting }) => {
        const [from, to] = resting ? (['always', 'demand'] as const) : (['demand', 'always'] as const)
        if (get().frameloop === from) get().setFrameloop(to)
      }),
    )
    return () => {
      stir()
      for (const type of INPUTS) window.removeEventListener(type, wake, { capture: true })
      for (const stop of stops) stop()
      clearInterval(timer)
    }
  }, [get])

  useFrame(({ camera, frameloop }) => {
    const { at, lens } = seen.current
    if (!at.equals(camera.matrixWorld) || !lens.equals(camera.projectionMatrix)) {
      at.copy(camera.matrixWorld)
      lens.copy(camera.projectionMatrix)
      stir()
    }
    if (frameloop === 'always' && still()) useRest.setState({ resting: true })
  })
  return null
}
