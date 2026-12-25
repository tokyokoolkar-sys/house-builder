// v54: what is indoors, for the light: in a room with something over it, as at night a room has a light of its own
// (roomLights.ts). A courtyard, a porch and a terrace are outdoors. Asked for the walker, whose light goes with them
// (SunSky.tsx), and for Bounced light's probes (gi/ddgiSystem.ts).
import { useFrame } from '@react-three/fiber'
import { useRef, useState } from 'react'
import { pointInPolygon } from '../../core/geometry'
import { levelBase, levelTop } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Vec2 } from '../../core/types'
import { houseView } from '../../core/view'
import { sampleOutline } from '../../features/roofs/outline'
import { drawnStyle } from '../../features/roofs/roofGeometry'
import { roofSurfaces } from '../../features/roofs/surface'
import type { Room } from '../../features/walls/rooms'
import { roomsFor } from '../../features/walls/useRooms'
import type { ProbeLayout } from '../gi/probeLayout'
import { stir } from '../rest'
import { useWalk } from '../walk/walkStore'
import { hasCover, roomOf, size } from './roomLights'

/** a floor may lie this far under its level's own */
const SUNK = 1.5
/** feet this near a level's top stand on the next one */
const ON_TOP = 0.1
/** the light takes this long to go from outdoors to a room's (s), in so many steps, each a new light map */
const GLIDE_S = 0.6
const STEPS = 6

/** What was asked of a house before: the walker asks every frame. */
const known = new WeakMap<HouseDoc, { covered: Map<Room, boolean>; ceilings: Map<Id, (at: Vec2) => number> }>()
const knownOf = (view: HouseDoc) => known.get(view) ?? known.set(view, { covered: new Map(), ceilings: new Map() }).get(view)!

function isCovered(view: HouseDoc, room: Room, level: Id): boolean {
  const { covered } = knownOf(view)
  if (!covered.has(room)) covered.set(room, hasCover(view, room, level))
  return covered.get(room)!
}

/** How high a level's rooms go over a point: to the underside of the roof over it, or without one to the walls' tops. */
function ceilingOf(view: HouseDoc, level: Id): (at: Vec2) => number {
  const { ceilings } = knownOf(view)
  let ceiling = ceilings.get(level)
  if (!ceiling) {
    const top = levelTop(view, level)
    // A flat roof counts only where it hangs under the walls' tops; its own reading (surface.ts) is too slow for so many points.
    const roofs = Object.values(view.roofs).flatMap((roof) => {
      if (roof.levelId !== level) return []
      if (drawnStyle(roof) !== 'flat') return [roofSurfaces(view, roof)]
      if (roof.baseOffset >= 0) return []
      const outline = sampleOutline(roof.nodes, roof.bulges)
      return [(at: Vec2) => (pointInPolygon(at, outline) ? { under: top + roof.baseOffset } : null)]
    })
    ceiling = (at) => {
      const over = roofs.flatMap((roof) => roof(at)?.under ?? [])
      return over.length ? Math.max(...over) : top
    }
    ceilings.set(level, ceiling)
  }
  return ceiling
}

/** Whether feet standing here are in a room with something over it. */
export function isIndoors(view: HouseDoc, feet: { x: number; y: number; z: number }): boolean {
  return view.levels.some(({ id }) => {
    if (levelBase(view, id) > feet.y + SUNK) return false
    const room = roomOf(feet, roomsFor(view, id))
    return room !== undefined && isCovered(view, room, id) && feet.y + ON_TOP < ceilingOf(view, id)(feet)
  })
}

/**
 * Which of Bounced light's probes stand in a room with something over it, 1 or 0 for each as the grid numbers them (along
 * x, then y, then z): between its level's floor and what is over it.
 */
export function probesInRooms(view: HouseDoc, { origin, spacing, counts: [nx, ny, nz] }: ProbeLayout, into: Float32Array): void {
  into.fill(0)
  const place = (ix: number, iz: number): Vec2 => ({ x: origin.x + ix * spacing.x, z: origin.z + iz * spacing.z })
  for (const { id } of view.levels) {
    // The largest room first: one inside another has its own word, as in roomOf.
    const covered = new Uint8Array(nx * nz)
    for (const room of [...roomsFor(view, id)].sort((a, b) => size(b) - size(a))) {
      const [xs, zs] = [room.polygon.map((p) => p.x), room.polygon.map((p) => p.z)]
      const word = isCovered(view, room, id) ? 1 : 0
      const [x0, x1] = [Math.max(0, Math.ceil((Math.min(...xs) - origin.x) / spacing.x)), Math.min(nx - 1, Math.floor((Math.max(...xs) - origin.x) / spacing.x))]
      const [z0, z1] = [Math.max(0, Math.ceil((Math.min(...zs) - origin.z) / spacing.z)), Math.min(nz - 1, Math.floor((Math.max(...zs) - origin.z) / spacing.z))]
      for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) if (pointInPolygon(place(ix, iz), room.polygon)) covered[ix + nx * iz] = word
    }
    const ceiling = ceilingOf(view, id)
    const base = levelBase(view, id)
    covered.forEach((word, column) => {
      if (!word) return
      const [ix, iz] = [column % nx, Math.floor(column / nx)]
      const at = place(ix, iz)
      const under = ceiling(at)
      for (let iy = 0; iy < ny; iy++) {
        const y = origin.y + iy * spacing.y
        if (y > base - 1e-3 && y < under) into[ix + nx * (iy + ny * iz)] = 1
      }
    })
  }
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
