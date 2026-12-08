// Paste and duplicate (SPEC v8 Q16): the group waiting in usePlacing follows the pointer as a
// ghost and lands on a click. Also adding a point by double-click (Q19).
// Both listen to the DOM, not to meshes: walls and openings stop their own events, and a click that
// places a group must never reach them.
import { useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { insertClip, type Placement } from '../core/group'
import { cancelPlacing, clipCentre, commitClip, usePlacing, type Placing } from '../core/groupActions'
import { levelBase } from '../core/levels'
import { useHouse } from '../core/store'
import { useUI } from '../core/ui'
import { GroupGhost } from './GroupGhost'
import { doubleClick, type FirstPress } from './placing/doubleClick'
import { groupOffset } from './placing/offset'
import { planPoint, rayAt } from './placing/ray'

/** A left press that travelled further than this was a drag, not a click. */
const CLICK_SLOP_PX = 4

interface Pointer {
  clientX: number
  clientY: number
  shiftKey: boolean
}

function PlacingGhost({ placing, last }: { placing: Placing; last: RefObject<Pointer | null> }) {
  const { clip, verb, levels } = placing
  const get = useThree((s) => s.get)
  const doc = useHouse((s) => s.doc)
  const centre = useMemo(() => clipCentre(clip), [clip])
  const [offset, setOffset] = useState<{ x: number; z: number } | null>(null)

  useEffect(() => {
    const { camera, gl } = get()
    const canvas = gl.domElement
    const offsetAt = (pointer: Pointer) => {
      const { doc } = useHouse.getState()
      const point = planPoint(rayAt(pointer, canvas, camera), levelBase(doc, useUI.getState().activeLevelId))
      return point && groupOffset(point, centre, pointer.shiftKey)
    }
    const follow = (pointer: Pointer) => {
      const next = offsetAt(pointer)
      // The same object while the snapped spot stays, so validity is not worked out again.
      if (next) setOffset((was) => (was && was.x === next.x && was.z === next.z ? was : next))
    }
    // After Ctrl+V the pointer may not move for a while.
    if (last.current) follow(last.current)

    let down: Pointer | null = null
    const onEvent = (event: MouseEvent) => {
      if (event.type === 'pointermove') {
        if (event.target === canvas) follow(event)
        return
      }
      // Middle and right buttons stay the camera's; a right click cancels through useRightClick.
      if (event.target !== canvas || event.button !== 0) return
      event.stopPropagation()
      if (event.type === 'pointerdown') down = event
      if (event.type !== 'click' || !down) return
      if (Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) > CLICK_SLOP_PX) return
      const at = offsetAt(event)
      if (at && commitClip(verb, clip, { centre: { x: 0, z: 0 }, offset: at }, { freshIds: true, levels })) cancelPlacing()
    }
    const types = ['pointermove', 'pointerdown', 'pointerup', 'click', 'dblclick'] as const
    for (const type of types) window.addEventListener(type, onEvent, true)
    return () => {
      for (const type of types) window.removeEventListener(type, onEvent, true)
    }
  }, [get, clip, verb, levels, centre, last])

  const placement = useMemo<Placement | null>(() => offset && { centre: { x: 0, z: 0 }, offset }, [offset])
  const invalid = useMemo(
    () => placement !== null && 'error' in insertClip(doc, clip, placement, { freshIds: true, levels }),
    [doc, clip, placement, levels],
  )
  return placement ? <GroupGhost clip={clip} placement={placement} levels={levels} invalid={invalid} /> : null
}

export function PlacingLayer() {
  const placing = usePlacing((s) => s.placing)
  const get = useThree((s) => s.get)
  const last = useRef<Pointer | null>(null)

  useEffect(() => {
    const { gl } = get()
    const canvas = gl.domElement
    let first: FirstPress | null = null
    const move = ({ clientX, clientY, shiftKey }: PointerEvent) => void (last.current = { clientX, clientY, shiftKey })
    // What stood before the first of the two clicks: they select, deselect or place on their own.
    const press = (event: MouseEvent) => {
      if (event.detail !== 1) return
      first = { selection: useUI.getState().selection, doc: useHouse.getState().doc, placing: usePlacing.getState().placing !== null }
    }
    // In the bubble phase, after the meshes: a handle's own double-click (straighten) has run by now.
    const twice = (event: MouseEvent) => {
      if (event.target !== canvas || event.button !== 0 || event.shiftKey || !first) return
      const { camera, scene } = get()
      doubleClick(first, rayAt(event, canvas, camera), scene)
    }
    window.addEventListener('pointermove', move, true)
    window.addEventListener('mousedown', press, true)
    window.addEventListener('dblclick', twice)
    return () => {
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('mousedown', press, true)
      window.removeEventListener('dblclick', twice)
    }
  }, [get])

  return placing ? <PlacingGhost placing={placing} last={last} /> : null
}
