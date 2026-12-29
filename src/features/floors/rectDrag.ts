// v57 (SPEC v57 rule 11): a press that moves draws a rectangle, wherever it begins; one that stays where it is, is the click's.
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useRef, useState } from 'react'
import { currentLevel } from '../../core/levels'
import { tapAllowed } from '../../core/pointer'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Vec2 } from '../../core/types'
import { pastClickSlop } from '../stairs/stairDrag'

export const rectangle = (a: Vec2, b: Vec2): Vec2[] => [{ x: a.x, z: a.z }, { x: b.x, z: a.z }, { x: b.x, z: b.z }, { x: a.x, z: b.z }]

interface Press {
  from: Vec2
  to: Vec2
  client: { x: number; y: number }
  dragged: boolean
  /** the house and the storey it was made on: on another it means nothing any more */
  doc: HouseDoc
  levelId: Id
}

export interface RectDrag {
  /** the corner it began in and the one under the pointer, while it is pulled */
  corners: readonly [Vec2, Vec2] | null
  down: (at: Vec2, event: ThreeEvent<PointerEvent>) => void
  move: (at: Vec2, event: ThreeEvent<PointerEvent>) => void
  /** gives it up; false when nothing was being pulled */
  drop: () => boolean
}

/** `done` is given its corners when it is let go. */
export function useRectDrag(done: (nodes: Vec2[]) => void): RectDrag {
  const press = useRef<Press | null>(null)
  const [corners, setCorners] = useState<RectDrag['corners']>(null)
  const latest = useRef(done)
  useEffect(() => {
    latest.current = done
  })
  const end = () => {
    press.current = null
    setCorners(null)
  }
  // On the window, so that a release anywhere ends it, even over the bar.
  useEffect(() => {
    const released = (event: PointerEvent) => {
      const held = press.current
      if (event.button !== 0 || !held) return
      end()
      const stale = held.doc !== useHouse.getState().doc || held.levelId !== currentLevel().id
      // v20 rule 2: a touch a second finger joined was the camera's.
      if (held.dragged && !stale && tapAllowed(event)) latest.current(rectangle(held.from, held.to))
    }
    window.addEventListener('pointerup', released)
    window.addEventListener('pointercancel', end)
    return () => {
      window.removeEventListener('pointerup', released)
      window.removeEventListener('pointercancel', end)
    }
  }, [])
  return {
    corners,
    down(at, event) {
      if (!tapAllowed(event)) return
      press.current = { from: at, to: at, client: { x: event.clientX, y: event.clientY }, dragged: false, doc: useHouse.getState().doc, levelId: currentLevel().id }
    },
    move(at, event) {
      const held = press.current
      if (!held) return
      // The button is no longer down, so the release went unseen.
      if (!(event.buttons & 1)) return end()
      held.dragged ||= pastClickSlop(held.client, event)
      if (!held.dragged || (corners && held.to.x === at.x && held.to.z === at.z)) return
      held.to = at
      setCorners([held.from, at])
    },
    drop() {
      const pulled = press.current?.dragged === true
      end()
      return pulled
    },
  }
}
