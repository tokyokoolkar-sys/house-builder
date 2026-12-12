// v19 (SPEC rule 6): bending one edge of a selected floor by the handle at its middle, as a roof's edge bends
// (roofs/RoofHandles `dragEdge`): the pointer's distance from the chord asks for a bend, caught by a smooth bend in
// snap reach; the curve is held to the lot and a bend that crosses the outline is refused. One commit on release.
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { Plane, Vector3 } from 'three'
import { wallsOnLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { FloorShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { snapRoofBend } from '../roofs/draft'
import { edgeBulgeUnder } from '../roofs/handles'
import { edgeOf } from '../roofs/outline'
import { clearSnapMark, eventSnapRadius, objectSnapAllowed, useSnapMark } from '../snapping'
import { curveLength, curvePointAt } from '../walls'
import { bendFloorEdge, floorBulges } from './floorOutline'
import { handlePlaneY } from './platformGeometry'
import { clickSlop, doubleTap, fingerCancelled, fromFinger } from '../../core/pointer'

export const BEND_LABEL = 'Bend floor edge'

export interface EdgeBend {
  index: number
  /** the floor as bent so far: the last bend that was not refused */
  floor: FloorShape
  /** why the pointer's bend is refused, while it is */
  refused: string | null
}

export interface BendHandlers {
  onPointerDown: (event: ThreeEvent<PointerEvent>) => void
  onPointerMove: (event: ThreeEvent<PointerEvent>) => void
  onDoubleClick: (event: ThreeEvent<MouseEvent>) => void
  /** v20 rule 1: takes the click, and a finger's double-tap straightens as a double-click does */
  onClick: (event: ThreeEvent<MouseEvent>) => void
}

const level = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()

/** One commit, unless the floor is gone or has changed since the press; nothing when the bend is the floor's own. */
export function commitBend(from: FloorShape, to: FloorShape): void {
  const { doc, commit } = useHouse.getState()
  const current = doc.floors[from.id]
  if (!current || JSON.stringify(current) !== JSON.stringify(from) || JSON.stringify(from) === JSON.stringify(to)) return
  commit(BEND_LABEL, (draft) => {
    const floor = draft.floors[from.id]
    if (to.bulges) floor.bulges = [...to.bulges]
    else delete floor.bulges
  })
}

/** `enabled` is false once the handles go (edit mode left, level changed), which abandons a bend. */
export function useEdgeBend(floor: FloorShape, enabled: boolean) {
  const [bend, setBend] = useState<EdgeBend | null>(null)
  const active = useRef<EdgeBend | null>(null)
  const session = useRef<{ end: (commit: boolean) => void; from: { x: number; y: number }; moved: boolean } | null>(null)
  useEffect(() => () => session.current?.end(false), [])
  useEffect(() => {
    if (!enabled) session.current?.end(false)
  }, [enabled])
  useToolKey('Escape', () => {
    if (!session.current) return false
    session.current.end(false)
    return true
  })

  const show = (next: EdgeBend | null) => {
    active.current = next
    setBend(next)
  }

  const straighten = (index: number) => {
    const straight = bendFloorEdge(floor, index, 0, useHouse.getState().doc)
    if (typeof straight !== 'string') commitBend(floor, straight)
  }

  const handlersFor = (index: number): BendHandlers => ({
    onPointerDown: (event) => {
      if (event.button !== 0) return
      event.stopPropagation()
      session.current?.end(false)
      const target = event.target as Element
      target.setPointerCapture(event.pointerId)
      const pressedOn = useHouse.getState().doc
      const end = (commit: boolean) => {
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onCancel)
        const held = session.current
        session.current = null
        clearSnapMark()
        const finished = active.current
        show(null)
        target.releasePointerCapture(event.pointerId)
        if (!commit || !finished || !held?.moved || useHouse.getState().doc !== pressedOn) return
        if (finished.refused) useUI.getState().toast(finished.refused)
        else commitBend(floor, finished.floor)
      }
      const onUp = () => end(true)
      window.addEventListener('pointerup', onUp)
      // v20 rule 2: a second finger landing gives the drag up.
      const onCancel = (cancel: Event) => {
        if (fingerCancelled(cancel)) end(false)
      }
      window.addEventListener('pointercancel', onCancel)
      session.current = { end, from: { x: event.clientX, y: event.clientY }, moved: false }
      active.current = { index, floor, refused: null }
    },
    onPointerMove: (event) => {
      const held = active.current
      const now = session.current
      if (!held || !now || held.index !== index) return
      event.stopPropagation()
      if (!(event.buttons & 1)) return now.end(false)
      now.moved ||= Math.hypot(event.clientX - now.from.x, event.clientY - now.from.y) > clickSlop()
      if (!now.moved) return
      const { doc } = useHouse.getState()
      const y = handlePlaneY(doc, floor)
      level.constant = -y
      if (!event.ray.intersectPlane(level, hit)) return
      const point = { x: hit.x, z: hit.z }
      const bulges = floorBulges(floor)
      const { a, b } = edgeOf(floor.nodes, bulges, index)
      const raw = edgeBulgeUnder(a, b, point, wallsOnLevel(doc, floor.levelId))
      const smooth = objectSnapAllowed(event.nativeEvent) ? snapRoofBend(raw, { nodes: floor.nodes, bulges }, index, eventSnapRadius(event, point, y)) : null
      const result = bendFloorEdge(floor, index, smooth ?? raw, doc)
      if (typeof result === 'string') return show({ ...held, refused: result })
      if (smooth === null) clearSnapMark()
      else {
        const edge = edgeOf(result.nodes, floorBulges(result), index)
        useSnapMark.getState().show({ at: curvePointAt(edge, curveLength(edge) / 2), mark: 'mid', y })
      }
      show({ index, floor: result, refused: null })
    },
    // Straightens the edge, as a roof's does. A finger's double-tap was taken by its second tap's click.
    onDoubleClick: (event) => {
      event.stopPropagation()
      if (!fromFinger(event)) straighten(index)
    },
    // The handle takes the click, so a selected floor is not deselected by it.
    onClick: (event) => {
      event.stopPropagation()
      if (doubleTap(event)) straighten(index)
    },
  })

  return { bend, handlersFor }
}
