// v57: what a part of the row shows in the hand and leaves in the house has its shaders made before it is first held, and keeps them.
// The first of each held the picture up by 0.15 to 0.7 s while the graphics card's driver made them, and a roof by the room had
// them made anew at every room, as three lets go of a shader with the last mesh drawn with it. Each part is drawn by its own
// components in a group that is in no scene; its shaders are made one after the other, each while the page has nothing to do.
import { createPortal, useFrame } from '@react-three/fiber'
import { Component, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Group, type Mesh } from 'three'
import { patternsIn, piecesOf, type PatternOf } from '../finishes/patternsAhead'
import { holdForHand, shadersOf, standInsFor, whenAhead } from '../../scene/gi/shapesAhead'
import { useBar } from './barStore'
import { nextStep, pictureName, TOGETHER, type Step } from './handsParts'
import { partRecord } from './kinds'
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

interface MakeProps extends Pick<Step, 'name' | 'held' | 'first'> {
  /** what is drawn of it */
  group: Group
  /** the sorts of mesh that are made already */
  had: Set<string>
  onDone: (name: string, patterns: readonly PatternOf[]) => void
}

const sortOf = (standIn: Mesh) => standIn.userData.shapeKey as string
const warn = (error: unknown) => console.warn('Making the shaders of a part ahead failed', error)

/** Makes what is in `group`. */
function Make({ name, group, had, held, first, onDone }: MakeProps) {
  useEffect(() => {
    let live = true
    const make = async () => {
      const all = standInsFor(group)
      const size = first ? TOGETHER : 1
      let left = Array.from({ length: Math.ceil(all.length / size) }, (_, i) => all.slice(i * size, (i + 1) * size))
      // What fails is asked for once more after the rest, and is then made as it is drawn.
      for (let turn = 0; turn < 2; turn++) {
        const failed: Mesh[][] = []
        for (const some of left.map((group) => group.filter((one) => !had.has(sortOf(one))))) {
          if (some.length === 0) continue
          await quiet(held)
          if (!live) return
          try {
            // Also when another piece went before this one meanwhile: it comes back for the rest. Not what could not be made.
            if (await shadersOf(some, first)) for (const one of some) had.add(sortOf(one))
          } catch (error) {
            warn(error)
            failed.push(some)
          }
        }
        left = failed
      }
    }
    make()
      .catch(warn)
      .finally(() => live && onDone(name, first ? patternsIn(group) : []))
    return () => {
      live = false
    }
  }, [name, group, had, held, first, onDone])
  return null
}

/**
 * Draws the patterns of the framed picture, each piece right after a picture of its own. Of one that is framed no longer the rest is left:
 * whoever goes along a strip leaves nothing waiting behind.
 */
function DrawPatterns({ name, patterns, onDrawn }: { name: string; patterns: readonly PatternOf[]; onDrawn: (name: string) => void }) {
  useEffect(() => {
    let live = true
    const draw = async () => {
      for (const piece of patterns.flatMap(piecesOf)) {
        await quiet(true)
        if (!live) return
        piece()
      }
    }
    draw()
      .catch(warn)
      .finally(() => live && onDrawn(name))
    return () => {
      live = false
    }
  }, [name, patterns, onDrawn])
  return null
}

/** What cannot be drawn here is left out, and said: nobody sees it, and the house stays on the screen. */
class Caught extends Component<{ onThrow: () => void; children: ReactNode }, { thrown: boolean }> {
  override state = { thrown: false }
  static getDerivedStateFromError() {
    return { thrown: true }
  }
  override componentDidCatch(error: unknown) {
    warn(error)
    this.props.onThrow()
  }
  override render() {
    return this.state.thrown ? null : this.props.children
  }
}

/** One that wears what is not drawn yet waits for that, and its shaders with it. */
function Drawn({ step: { drawn, name, held, first }, had, onDone }: { step: Step } & Pick<MakeProps, 'had' | 'onDone'>) {
  const [group] = useState(() => new Group())
  return (
    <Caught onThrow={() => onDone(name, [])}>
      <Suspense>
        {createPortal(drawn, group)}
        <Make name={name} held={held} first={first} had={had} onDone={onDone} group={group} />
      </Suspense>
    </Caught>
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
const newTurn = (n: number) => ({ n, had: new Set<string>(), done: new Set<string>(), patterns: new Map<string, readonly PatternOf[]>() })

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
  const next = ready !== 'no' && turn.n > 0 ? nextStep(turn.done, inHand.part, inHand.framed) : null
  const step = next && (next.held || ready === 'all') ? next : null
  const { held = false, first = false } = step ?? {}
  // After all that the light waits for, and before what nobody asked for yet.
  const framed = pictureName(inHand.part, inHand.framed)
  const patterns = first ? undefined : turn.patterns.get(framed)
  useEffect(() => (first ? holdForHand() : undefined), [first, turn.n])
  const onDone = useCallback(
    (made: string, patterns: readonly PatternOf[]) => {
      // Told a moment later, when another turn may have begun: that has all of it to make again.
      void quiet(held).then(() => setTurn((now) => (now.n === turn.n ? { ...now, done: new Set([...now.done, made]), patterns: patterns.length > 0 ? new Map([...now.patterns, [made, patterns]]) : now.patterns } : now)))
    },
    [held, turn.n],
  )
  const onDrawn = useCallback((drawn: string) => setTurn((now) => ({ ...now, patterns: new Map([...now.patterns].filter(([name]) => name !== drawn)) })), [])
  return (
    <>
      <Hand key={part ?? ''} part={part} onHand={setInHand} />
      {patterns ? <DrawPatterns name={framed} patterns={patterns} onDrawn={onDrawn} /> : step ? <Drawn key={`${turn.n}:${step.name}`} step={step} had={turn.had} onDone={onDone} /> : null}
    </>
  )
}
