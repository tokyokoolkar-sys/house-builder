// v57: what a part of the row shows in the hand and leaves in the house has its shaders made before it is first held, and keeps them.
// The first of each held the picture up by 0.15 to 0.7 s while the graphics card's driver made them, and a roof by the room had
// them made anew at every room, as three lets go of a shader with the last mesh drawn with it. Each part is drawn by its own
// components in a group that is in no scene; its shaders are made one after the other, each while the page has nothing to do.
import { createPortal, useFrame } from '@react-three/fiber'
import { Suspense, useEffect, useRef, useState, type FC } from 'react'
import { Group } from 'three'
import { shadersOf, standInsFor, whenAhead } from '../../scene/gi/shapesAhead'
import { PARTS } from './handsParts'

/** the house is on the screen, and the browser is done with what loading left it */
const PICTURES = 60

/** how long the hand has to be still, and how long is waited for that at most, ms: a button that is held is always waited for */
const STILL = 400
const PATIENCE = 6000
/** a picture that takes longer than this has no time to give, ms */
const BUSY = 24

/** The hand: whether a button of the mouse, a finger or a pen is down, and when it moved or pressed last. */
const hand = { down: false, at: 0 }
if (typeof window !== 'undefined') {
  const hear = (types: readonly string[], heard: () => void) => types.forEach((type) => window.addEventListener(type, heard, { capture: true, passive: true }))
  hear(['pointerdown', 'pointermove', 'wheel', 'keydown', 'pointerup'], () => void (hand.at = performance.now()))
  hear(['pointerdown'], () => void (hand.down = true))
  hear(['pointerup', 'pointercancel', 'blur'], () => void (hand.down = false))
}

/** The next moment right after a picture that nothing hurries. The browser's own idle time hardly comes while pictures are drawn one after the other. */
const quiet = () =>
  new Promise<void>((resolve) => {
    const from = performance.now()
    let last = from
    const look = (now: number) => {
      const took = now - last
      last = now
      const still = now - hand.at > STILL || now - from > PATIENCE
      if (still && !hand.down && took < BUSY) setTimeout(resolve)
      else requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })

/** Makes what is in `group`. `had`: the sorts of mesh that are made already. */
function Make({ group, had, onDone }: { group: Group; had: Set<string>; onDone: () => void }) {
  useEffect(() => {
    let live = true
    const make = async () => {
      for (const one of standInsFor(group)) {
        const sort = one.userData.shapeKey as string
        if (had.has(sort)) continue
        await quiet()
        if (!live) return
        await shadersOf([one])
        if (live) had.add(sort)
      }
    }
    make()
      .catch((error: unknown) => console.warn('Making the shaders of a part ahead failed', error))
      .finally(() => live && onDone())
    return () => {
      live = false
    }
  }, [group, had, onDone])
  return null
}

/** One that wears what is not drawn yet waits for that, and its shaders with it. */
function Part({ Drawn, had, onDone }: { Drawn: FC; had: Set<string>; onDone: () => void }) {
  const [group] = useState(() => new Group())
  return (
    <Suspense>
      {createPortal(<Drawn />, group)}
      <Make group={group} had={had} onDone={onDone} />
    </Suspense>
  )
}

export function HandsAhead() {
  const drawn = useRef(0)
  const [ready, setReady] = useState(false)
  /** how often something that makes shaders has come: what the one before had made went with it */
  const [turn, setTurn] = useState({ n: 0, had: new Set<string>() })
  const [at, setAt] = useState(0)
  useFrame(() => {
    if (!ready && ++drawn.current > PICTURES) setReady(true)
  })
  useEffect(() => whenAhead(() => (setTurn(({ n }) => ({ n: n + 1, had: new Set() })), setAt(0))), [])
  const [next] = useState(() => () => void quiet().then(() => setAt((n) => n + 1)))
  if (!ready || turn.n === 0 || at >= PARTS.length) return null
  return <Part key={`${turn.n}:${at}`} Drawn={PARTS[at]} had={turn.had} onDone={next} />
}
