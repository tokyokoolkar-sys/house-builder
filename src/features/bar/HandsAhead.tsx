// v57: what a part of the row shows in the hand and leaves in the house has its shaders made before it is first held, and keeps them.
// The first of each held the picture up by 0.15 to 0.7 s while the graphics card's driver made them, and a roof by the room had
// them made anew at every room, as three lets go of a shader with the last mesh drawn with it. Each part is drawn by its own
// components in a group that is in no scene; its shaders are made one after the other, each while the page has nothing to do.
import { createPortal, useFrame } from '@react-three/fiber'
import { Suspense, useCallback, useEffect, useRef, useState, type FC } from 'react'
import { Group, type Mesh } from 'three'
import { holdForHand, shadersOf, standInsFor, whenAhead } from '../../scene/gi/shapesAhead'
import { useBar } from './barStore'
import { nextPiece, PARTS } from './handsParts'
import { partRecord } from './kinds'
import type { Piece } from './kinds/record'
import type { PartId } from './kinds/row'

/** the house is on the screen, and the browser is done with what loading left it */
const PICTURES = 60
/** as soon as the house is drawn in the light it will have, for what somebody has in the hand already (as PlainAhead waits) */
const PICTURES_HELD = 20

/** how long the hand has to be still, and how long is waited for that at most, ms: a button that is held is always waited for */
const STILL = 400
const PATIENCE = 6000
/** a picture that takes longer than this has no time to give, ms */
const BUSY = 24
/** how many sorts of the framed picture go in one compile: side by side they take less time, and one picked meanwhile waits for no more */
const TOGETHER = 8

/** The hand: whether a button of the mouse, a finger or a pen is down, and when it moved or pressed last. */
const hand = { down: false, at: 0 }
if (typeof window !== 'undefined') {
  const hear = (types: readonly string[], heard: () => void) => types.forEach((type) => window.addEventListener(type, heard, { capture: true, passive: true }))
  hear(['pointerdown', 'pointermove', 'wheel', 'keydown', 'pointerup'], () => void (hand.at = performance.now()))
  hear(['pointerdown'], () => void (hand.down = true))
  hear(['pointerup', 'pointercancel', 'blur'], () => void (hand.down = false))
}

/** The next moment right after a picture that nothing hurries. The browser's own idle time hardly comes while pictures are drawn one after the other. */
const quiet = (atOnce = false) =>
  new Promise<void>((resolve) => {
    const from = performance.now()
    let last = from
    const look = (now: number) => {
      const took = now - last
      last = now
      const still = now - hand.at > STILL || now - from > PATIENCE
      if (!hand.down && (atOnce || (still && took < BUSY))) setTimeout(resolve)
      else requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })

interface MakeProps {
  group: Group
  /** the sorts of mesh that are made already */
  had: Set<string>
  /** of what is in the hand: whoever took it is about to need it, so it does not wait for the hand to be still */
  held: boolean
  /** the framed picture itself: it goes before Bounced light, where that is being turned on (SPEC v57 rule 56) */
  first: boolean
  onDone: () => void
}

const sortOf = (standIn: Mesh) => standIn.userData.shapeKey as string

/** Makes what is in `group`. */
function Make({ group, had, held, first, onDone }: MakeProps) {
  useEffect(() => {
    let live = true
    const make = async () => {
      const all = standInsFor(group)
      const size = first ? TOGETHER : 1
      for (let i = 0; i < all.length; i += size) {
        const some = all.slice(i, i + size).filter((one) => !had.has(sortOf(one)))
        if (some.length === 0) continue
        await quiet(held)
        if (!live) return
        // Also when another piece went before this one meanwhile: it comes back for the rest. Not what could not be made.
        if (await shadersOf(some, first)) for (const one of some) had.add(sortOf(one))
      }
    }
    make()
      .catch((error: unknown) => console.warn('Making the shaders of a part ahead failed', error))
      .finally(() => live && onDone())
    return () => {
      live = false
    }
  }, [group, had, held, first, onDone])
  return null
}

/** One that wears what is not drawn yet waits for that, and its shaders with it. */
function Part({ Drawn, ...made }: { Drawn: FC } & Omit<MakeProps, 'group'>) {
  const [group] = useState(() => new Group())
  return (
    <Suspense>
      {createPortal(<Drawn />, group)}
      <Make group={group} {...made} />
    </Suspense>
  )
}

const useNone = () => null

/** What is in the hand: the part, and which picture of it is framed. */
interface InHand {
  part: PartId | null
  framed: string | null
}

/** Tells what is in the hand. The picture by a hook of the part's own, so this comes anew with every part. */
function Hand({ part, onHand }: { part: PartId | null; onHand: (hand: InHand) => void }) {
  const useFramed: () => string | null = partRecord(part)?.strip?.useLook ?? useNone
  const framed = useFramed()
  useEffect(() => onHand({ part, framed }), [part, framed, onHand])
  return null
}

/** One coming of something that makes shaders: what the one before had made went with it. */
const newTurn = (n: number) => ({ n, had: new Set<string>(), done: new Set<Piece>() })

export function HandsAhead() {
  const drawn = useRef(0)
  /** for what is in the hand, and for everything */
  const [ready, setReady] = useState<'no' | 'hand' | 'all'>('no')
  const [turn, setTurn] = useState(() => newTurn(0))
  // Whoever opens a house and goes straight for one thing waits for that thing alone.
  const part = useBar((s) => s.part)
  const [inHand, setInHand] = useState<InHand>({ part: null, framed: null })
  useFrame(() => {
    if (ready === 'all') return
    drawn.current++
    if (drawn.current > PICTURES) setReady('all')
    else if (ready === 'no' && drawn.current > PICTURES_HELD) setReady('hand')
  })
  useEffect(() => whenAhead(() => setTurn(({ n }) => newTurn(n + 1))), [])
  const next = ready !== 'no' && turn.n > 0 ? nextPiece(turn.done, inHand.part, inHand.framed) : undefined
  const held = next !== undefined && partRecord(inHand.part)?.ahead?.includes(next) === true
  const piece = held || ready === 'all' ? next : undefined
  const first = held && inHand.framed !== null && next.look === inHand.framed
  // From one piece to the next too: the light would begin in between.
  useEffect(() => (first ? holdForHand() : undefined), [first, turn.n])
  const onDone = useCallback(() => {
    // Told a moment later, when another turn may have begun: that has all of it to make again.
    if (piece) void quiet(held).then(() => setTurn((now) => (now.n === turn.n ? { ...now, done: new Set(now.done).add(piece) } : now)))
  }, [piece, held, turn.n])
  return (
    <>
      <Hand key={part ?? ''} part={part} onHand={setInHand} />
      {piece ? <Part key={`${turn.n}:${PARTS.indexOf(piece)}`} Drawn={piece} had={turn.had} held={held} first={first} onDone={onDone} /> : null}
    </>
  )
}
