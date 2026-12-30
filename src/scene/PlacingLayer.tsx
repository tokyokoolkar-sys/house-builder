// Paste and duplicate (SPEC v8 Q16): the group waiting in usePlacing follows the pointer as a
// ghost and lands on a click. Also adding a point by double-click (Q19).
// Both listen to the DOM, not to meshes: walls and openings stop their own events, and a click that
// places a group must never reach them.
import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { insertClip, type Placement } from '../core/group'
import { cancelPlacing, clipCentre, commitClip, usePlacing, type Placing } from '../core/groupActions'
import { levelBase, useActiveLevel } from '../core/levels'
import { fineHeld } from '../core/noSnap'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { LABEL_LIFT } from '../features/walls/label'
import { GroupGhost } from './GroupGhost'
import { doubleClick, type FirstPress } from './placing/doubleClick'
import { groupOffset, placedBy } from './placing/offset'
import { planPoint, rayAt } from './placing/ray'
import { SceneLabel } from './SceneLabel'
import { clickSlop, doubleTap, fromFinger, isTouch, tapAllowed } from '../core/pointer'

interface Pointer {
  clientX: number
  clientY: number
  shiftKey: boolean
}

function PlacingGhost({ placing, last }: { placing: Placing; last: RefObject<Pointer | null> }) {
  const { clip, verb, levels, turns = 0 } = placing
  const get = useThree((s) => s.get)
  const doc = useHouse((s) => s.doc)
  const active = useActiveLevel()
  const centre = useMemo(() => clipCentre(clip), [clip])
  const [offset, setOffset] = useState<{ x: number; z: number } | null>(null)

  useEffect(() => {
    const { camera, gl } = get()
    const canvas = gl.domElement
    const offsetAt = (pointer: Pointer) => {
      const { doc } = useHouse.getState()
      const point = planPoint(rayAt(pointer, canvas, camera), levelBase(doc, useUI.getState().activeLevelId))
      return point && groupOffset(point, centre, fineHeld(pointer))
    }
    const follow = (pointer: Pointer) => {
      const next = offsetAt(pointer)
      // The same object while the snapped spot stays, so validity is not worked out again.
      if (next) setOffset((was) => (was && was.x === next.x && was.z === next.z ? was : next))
    }
    // After Ctrl+V the pointer may not move for a while. A finger has no hover: nothing shows before it presses.
    if (last.current && !isTouch()) follow(last.current)

    let down: Pointer | null = null
    const place = (pointer: Pointer) => {
      const at = offsetAt(pointer)
      if (at && commitClip(verb, clip, placedBy(centre, turns, at), { freshIds: true, levels })) cancelPlacing()
    }
    const onEvent = (event: MouseEvent) => {
      if (event.type === 'pointermove') {
        if (event.target === canvas) follow(event)
        return
      }
      // Middle and right buttons stay the camera's; a right click cancels through useRightClick.
      if (event.target !== canvas || event.button !== 0) return
      event.stopPropagation()
      if (event.type === 'pointerdown') down = event
      // v20 rule 7: a finger's press shows the group under it, and a finger dragged places where it lifts; a tap
      // places with its click, as a mouse's does. Once it lifts, nothing stays shown.
      if (event.type === 'pointerdown' && fromFinger(event)) follow(event)
      if (event.type === 'pointerup' && fromFinger(event) && down) {
        const dragged = Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) > clickSlop()
        if (dragged && tapAllowed(event)) place(event)
        setOffset(null)
        return
      }
      if (event.type !== 'click' || !down) return
      if (Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) > clickSlop()) return
      // v20 rule 2: a touch a second finger joined was the camera's.
      if (!tapAllowed(event)) return
      place(event)
    }
    const types = ['pointermove', 'pointerdown', 'pointerup', 'click', 'dblclick'] as const
    for (const type of types) window.addEventListener(type, onEvent, true)
    return () => {
      for (const type of types) window.removeEventListener(type, onEvent, true)
    }
  }, [get, clip, verb, levels, turns, centre, last])

  const placement = useMemo<Placement | null>(() => offset && placedBy(centre, turns, offset), [centre, turns, offset])
  // Whether it may land there takes a frame of its own the first time, and what it looks like some more, for as large a thing as a house of
  // forty rooms. It is shown when all of it is there.
  const [asked, setAsked] = useState(false)
  const [whole, setWhole] = useState(false)
  const onWhole = useCallback(() => setWhole(true), [])
  useFrame(() => {
    if (placement && !asked) setAsked(true)
  })
  useEffect(() => get().invalidate(), [get, placement])
  const landing = useMemo(() => placement && insertClip(doc, clip, placement, { freshIds: true, levels }), [doc, clip, placement, levels])
  if (!placement || !landing) return null
  const landed = 'doc' in landing ? landing : undefined
  return (
    <>
      {asked ? (
        <group visible={whole}>
          <GroupGhost clip={clip} placement={placement} levels={levels} invalid={!landed} landed={landed} itself onWhole={onWhole} />
        </group>
      ) : null}
      {/* Red says that it cannot go there, and this why. */}
      {'error' in landing ? (
        <SceneLabel at={[centre.x + offset!.x, levelBase(doc, active.id) + active.height + LABEL_LIFT, centre.z + offset!.z]}>{landing.error}</SceneLabel>
      ) : null}
    </>
  )
}

export function PlacingLayer() {
  const placing = usePlacing((s) => s.placing)
  const get = useThree((s) => s.get)
  const last = useRef<Pointer | null>(null)

  useEffect(() => {
    const { gl } = get()
    const canvas = gl.domElement
    let first: FirstPress | null = null
    const now = (): FirstPress => ({ selection: useUI.getState().selection, doc: useHouse.getState().doc, placing: usePlacing.getState().placing !== null })
    const move = ({ clientX, clientY, shiftKey }: PointerEvent) => void (last.current = { clientX, clientY, shiftKey })
    // What stood before the first of the two clicks: they select, deselect or place on their own.
    const press = (event: MouseEvent) => {
      // A finger's taps are followed below (v20 rule 1).
      if (event.detail !== 1 || isTouch()) return
      first = now()
    }
    // In the bubble phase, after the meshes: a handle's own double-click (straighten) has run by now.
    const twice = (event: MouseEvent) => {
      if (event.target !== canvas || event.button !== 0 || event.shiftKey || !first || isTouch()) return
      const { camera, scene } = get()
      doubleClick(first, rayAt(event, canvas, camera), scene)
    }
    // v20 rule 1: a finger's double-tap is its double-click. A tap's press cannot tell whether it is the first of two,
    // so the last two presses are kept: on the second tap, the one before it stood before the first.
    let pressedLast: FirstPress | null = null
    let pressedBefore: FirstPress | null = null
    const fingerPress = (event: PointerEvent) => {
      // Only a press on the canvas is half of a double-tap: a tap on the HUD between two is not one of them.
      if (!fromFinger(event) || event.button !== 0 || event.target !== canvas) return
      pressedBefore = pressedLast
      pressedLast = now()
    }
    const tapped = (event: MouseEvent) => {
      if (event.target !== canvas || event.button !== 0 || !pressedBefore || !doubleTap(event)) return
      const { camera, scene } = get()
      doubleClick(pressedBefore, rayAt(event, canvas, camera), scene)
    }
    window.addEventListener('pointermove', move, true)
    window.addEventListener('mousedown', press, true)
    window.addEventListener('dblclick', twice)
    window.addEventListener('pointerdown', fingerPress, true)
    window.addEventListener('click', tapped)
    return () => {
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('mousedown', press, true)
      window.removeEventListener('dblclick', twice)
      window.removeEventListener('pointerdown', fingerPress, true)
      window.removeEventListener('click', tapped)
    }
  }, [get])

  return placing ? <PlacingGhost placing={placing} last={last} /> : null
}
