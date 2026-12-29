// v57: moves a wall's end unseen while the page has nothing else to do, so the browser knows the code when a hand does it (rehearsal.ts).
import { useFrame } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { whenIdle } from '../core/whenIdle'
import { movesAhead } from '../features/floors/rehearsal'

/** the house is on the screen, and the browser is done with what loading left it */
const PICTURES = 30
const PRESSES = ['pointerdown', 'keydown'] as const

export function MoveAhead() {
  const drawn = useRef(0)
  const over = useRef(false)
  const [ready, setReady] = useState(false)
  useFrame(() => {
    if (!ready && ++drawn.current > PICTURES) setReady(true)
  })

  useEffect(() => {
    let callOff = () => {}
    const pressed = () => {
      over.current = true
      callOff()
    }
    // From the first press on the time is the hand's: what is left is left. On the window, so no tool can hide a press.
    for (const type of PRESSES) window.addEventListener(type, pressed, { capture: true, passive: true })
    const moves = movesAhead()
    const next = () => {
      if (!moves.next().done) callOff = whenIdle(next)
    }
    if (ready && !over.current) callOff = whenIdle(next)
    return () => {
      callOff()
      for (const type of PRESSES) window.removeEventListener(type, pressed, { capture: true })
    }
  }, [ready])
  return null
}
