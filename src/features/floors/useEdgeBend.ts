// v19 (SPEC rule 6): bending one edge of a selected floor by the handle at its middle, as a roof's edge bends
// (roofs/RoofHandles `dragEdge`): the pointer's distance from the chord asks for a bend, caught by a smooth bend in
// snap reach; the curve is held to the lot and a bend that crosses the outline is refused. One commit on release.
// v39 (SPEC v39 rule 3): a void's edges bend the same way, caught by a curved wall's circle too (voids/voidBend).
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { Plane, Vector3 } from 'three'
import { levelBase, wallsOnLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { FloorShape, HouseDoc, Void } from '../../core/types'
import { useUI } from '../../core/ui'
import { usePressedTwice } from '../../scene/pressedTwice'
import { snapRoofBend } from '../roofs/draft'
import { edgeBulgeUnder, shapeBendStep } from '../roofs/handles'
import { edgeOf } from '../roofs/outline'
import { clearSnapMark, eventSnapRadius, objectSnapAllowed, useSnapMark } from '../snapping'
import { bendWalls, wallCircleBulge } from '../voids/voidBend'
import { curveLength, curvePointAt } from '../walls'
import { bendFloorEdge, floorBulges } from './floorOutline'
import { handlePlaneY } from './platformGeometry'
import { clickSlop, doubleTap, fingerCancelled, fromFinger } from '../../core/pointer'

export const BEND_LABEL = 'Bend floor edge'
export const VOID_BEND_LABEL = 'Bend void edge'

/** what a bend handle bends: a floor, or v39 a void */
export type Bendable = FloorShape | Void
export type BendKind = 'floor' | 'void'

export interface EdgeBend<T extends Bendable = FloorShape> {
  index: number
  /** the floor (or void) as bent so far: the last bend that was not refused */
  floor: T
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

const storedIn = (doc: HouseDoc, kind: BendKind, id: string): Bendable | undefined => (kind === 'floor' ? doc.floors[id] : doc.voids[id])

/** One commit, unless the floor (or void) is gone or has changed since the press; nothing when the bend is its own. */
export function commitBend<T extends Bendable>(from: T, to: T, kind: BendKind = 'floor'): void {
  const { doc, commit } = useHouse.getState()
  const current = storedIn(doc, kind, from.id)
  if (!current || JSON.stringify(current) !== JSON.stringify(from) || JSON.stringify(from) === JSON.stringify(to)) return
  commit(kind === 'floor' ? BEND_LABEL : VOID_BEND_LABEL, (draft) => {
    const shape = storedIn(draft, kind, from.id)!
    if (to.bulges) shape.bulges = [...to.bulges]
    else delete shape.bulges
  })
}

/**
 * `enabled` is false once the handles go (edit mode left, level changed), which abandons a bend. A void's handles are
 * dragged on its level's floor and its edges caught by the curved walls of its level and the one below too.
 */
export function useEdgeBend<T extends Bendable>(floor: T, enabled: boolean, kind: BendKind = 'floor') {
  const [bend, setBend] = useState<EdgeBend<T> | null>(null)
  const active = useRef<EdgeBend<T> | null>(null)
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

  const show = (next: EdgeBend<T> | null) => {
    active.current = next
    setBend(next)
  }

  const pressed = usePressedTwice()
  // v57: only when both presses were on this handle: the first may have been the click that selected the floor.
  const straighten = (index: number) => {
    if (!pressed.twice(index)) return
    const straight = bendFloorEdge(floor, index, 0, useHouse.getState().doc)
    if (typeof straight !== 'string') commitBend(floor, straight, kind)
  }

  const handlersFor = (index: number): BendHandlers => ({
    onPointerDown: (event) => {
      if (event.button !== 0) return
      event.stopPropagation()
      pressed.press(index)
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
        else commitBend(floor, finished.floor, kind)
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
      const y = kind === 'floor' ? handlePlaneY(doc, floor as FloorShape) : levelBase(doc, floor.levelId)
      level.constant = -y
      if (!event.ray.intersectPlane(level, hit)) return
      const point = { x: hit.x, z: hit.z }
      const bulges = floorBulges(floor)
      const { a, b } = edgeOf(floor.nodes, bulges, index)
      const walls = kind === 'floor' ? wallsOnLevel(doc, floor.levelId) : bendWalls(doc, floor.levelId)
      // v46 (SPEC v46 rule 14): a floor's in 5 cm steps (1 cm with Shift); a void's as before.
      const raw = edgeBulgeUnder(a, b, point, walls, kind === 'floor' ? shapeBendStep(event.nativeEvent) : undefined)
      const snapping = objectSnapAllowed(event.nativeEvent)
      // v39: a void's edge takes a curved wall's circle first.
      const circle = snapping && kind === 'void' ? wallCircleBulge(a, b, point, walls) : null
      const smooth = circle ?? (snapping ? snapRoofBend(raw, { nodes: floor.nodes, bulges }, index, eventSnapRadius(event, point, y)) : null)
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
