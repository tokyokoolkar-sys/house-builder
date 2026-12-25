// v54: whether the walker is indoors, for the light that goes with them (SunSky.tsx): in a room with something over it,
// as at night a room has a light of its own (roomLights.ts). A courtyard, a porch and a terrace are outdoors.
import { useFrame } from '@react-three/fiber'
import { useRef, useState } from 'react'
import { levelBase, levelTop } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { houseView } from '../../core/view'
import type { Room } from '../../features/walls/rooms'
import { roomsFor } from '../../features/walls/useRooms'
import { stir } from '../rest'
import { useWalk } from '../walk/walkStore'
import { hasCover, roomOf } from './roomLights'

/** a floor may lie this far under its level's own */
const SUNK = 1.5
/** feet this near a level's top stand on the next one */
const ON_TOP = 0.1
/** the light takes this long to go from outdoors to a room's (s), in so many steps, each a new light map */
const GLIDE_S = 0.6
const STEPS = 6

const covers = new WeakMap<HouseDoc, Map<Room, boolean>>()

/** Whether feet standing here are in a room with something over it. */
export function isIndoors(view: HouseDoc, feet: { x: number; y: number; z: number }): boolean {
  let known = covers.get(view)
  if (!known) covers.set(view, (known = new Map()))
  for (const { id } of view.levels) {
    if (levelBase(view, id) > feet.y + SUNK || levelTop(view, id) < feet.y + ON_TOP) continue
    const room = roomOf(feet, roomsFor(view, id))
    if (!room) continue
    if (!known.has(room)) known.set(room, hasCover(view, room, id))
    if (known.get(room)) return true
  }
  return false
}

/** How much of a room's light the walker has: 1 in a room, 0 outdoors and in every view but Walk, gliding between as they pass a door. */
export function useIndoors(walking: boolean): number {
  const [shown, setShown] = useState(0)
  const at = useRef({ share: 0, standing: false })
  useFrame((_, delta) => {
    const { walker } = useWalk.getState()
    const standing = walking && walker !== null
    const target = standing && isIndoors(houseView(useHouse.getState().doc), walker.position) ? 1 : 0
    const now = at.current
    const step = delta / GLIDE_S
    // The first step into the house moves the whole view at once, and so does its light.
    now.share = standing && now.standing ? Math.min(Math.max(target, now.share - step), now.share + step) : target
    now.standing = standing
    if (now.share !== target) stir()
    setShown(Math.round(now.share * STEPS) / STEPS)
  })
  return shown
}
