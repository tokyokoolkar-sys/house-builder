// v57 (SPEC v57 rule 16): the wall's height and thickness arrows were there before its ends were, and never go for them (handleCrowd).
// So that the ends need not go for the arrows either, each arrow has several places on its wall, and stands at the first that leaves
// both ends their room on screen.
import { useFrame } from '@react-three/fiber'
import { useState } from 'react'
import { Vector3, type Camera } from 'three'
import { ARROW_PX } from '../../scene/ArrowHandle'
import type { Point3 } from '../../scene/arrowMath'
import { CROWD_PX } from '../../scene/handleCrowd'
import { pixelsPerMetre } from '../../scene/handleLook'
import { toScreen, type ViewSize } from '../../scene/screenPoint'

export interface ArrowPlace {
  at: Point3
  /** as ArrowHandle's: how far out from `at` it starts, on screen */
  gapPx: number
}

/** a place is left for one before it only when that is clear by this much more, or a slow zoom would swing it to and fro */
const SURE_PX = 6

const middle = new Vector3()
const seen = new Vector3()

/**
 * The first place that leaves every one of `ends` its room, else the first of those that leave the most. `direction`: the unit way the
 * arrow points; `now`: the place it has.
 */
export function roomyPlace(places: readonly ArrowPlace[], direction: Point3, ends: readonly Point3[], camera: Camera, size: ViewSize, now: number): number {
  let best = 0
  let most = -1
  for (let i = 0; i < places.length && most < ends.length; i++) {
    const { at, gapPx } = places[i]
    const depth = -seen.copy(at as Vector3).applyMatrix4(camera.matrixWorldInverse).z
    const out = (gapPx + ARROW_PX / 2) / pixelsPerMetre(camera, size.height, depth)
    if (!toScreen(middle.copy(at as Vector3).addScaledVector(direction as Vector3, out), camera, size, middle)) continue
    let clear = 0
    for (const end of ends) {
      const shown = toScreen(seen.copy(end as Vector3), camera, size, seen)
      if (!shown || Math.hypot(seen.x - middle.x, seen.y - middle.y) >= CROWD_PX + (i === now ? 1 : SURE_PX)) clear++
    }
    if (clear > most) [best, most] = [i, clear]
  }
  return best
}

/** The place an arrow has now, looked for every frame; `held`: it stays where it was taken. */
export function useRoomyPlace(places: readonly ArrowPlace[], direction: Point3, ends: readonly Point3[], held: boolean): ArrowPlace {
  const [place, setPlace] = useState(0)
  useFrame(({ camera, size }) => {
    if (held) return
    const next = roomyPlace(places, direction, ends, camera, size, place)
    if (next !== place) setPlace(next)
  })
  return places[place]
}
