// Reference houses (SPEC v8 Q2): a dev-only mode that shows one saved house from a fixed view,
// so a version's look can be compared with the last one picture by picture.
import { Vector3 } from 'three'
import { GROUND_LEVEL_ID } from '../core/constants'
import { signedArea } from '../core/geometry'
import { levelBase, wallTop } from '../core/levels'
import type { HouseDoc, Vec2 } from '../core/types'
import { floorOutline } from '../features/floors/floorOutline'
import { polyline } from '../features/walls/arc'
import { roomsFor } from '../features/walls/useRooms'

/** 0–3 outside from four sides, 4 inside at eye height, 5 top down */
export const REF_VIEWS = 6
const EYE_HEIGHT = 1.6
const OUTSIDE_POLAR = (62 * Math.PI) / 180
const OUTSIDE_FOV = 35
const INSIDE_FOV = 70

export interface RefParams {
  name: string
  view: number
}

/** `?ref=<name>&view=<n>`; null when absent or malformed. Names are plain words, so no path can sneak in. */
export function readRefParams(search: string): RefParams | null {
  const params = new URLSearchParams(search)
  const name = params.get('ref')
  if (!name || !/^[a-z0-9-]+$/.test(name)) return null
  const view = Number(params.get('view') ?? 0)
  if (!Number.isInteger(view) || view < 0 || view >= REF_VIEWS) return null
  return { name, view }
}

/** Set once by main.tsx before the first render; null in normal use and always in a production build. */
let current: RefParams | null = null
export const setRefParams = (params: RefParams | null) => void (current = params)
export const refParams = (): RefParams | null => current

export interface RefShot {
  position: Vector3
  target: Vector3
  fov: number
}

interface Bounds {
  min: Vec2
  max: Vec2
  top: number
}

/** Everything drawn on the ground plan, plus the highest wall top, so every house fills the picture alike. */
function houseBounds(doc: HouseDoc): Bounds {
  const points: Vec2[] = [
    ...Object.values(doc.walls).flatMap((wall) => polyline(wall)),
    ...Object.values(doc.floors).flatMap((f) => floorOutline(f)),
    ...Object.values(doc.roofs).flatMap((r) => r.nodes),
    ...Object.values(doc.columns).map((c) => c.at),
    ...Object.values(doc.stairs).map((s) => s.at),
  ]
  if (points.length === 0) points.push({ x: -4, z: -4 }, { x: 4, z: 4 })
  const xs = points.map((p) => p.x)
  const zs = points.map((p) => p.z)
  let top = 3
  for (const wall of Object.values(doc.walls)) {
    top = Math.max(top, levelBase(doc, wall.levelId) + wallTop(doc, wall))
  }
  return { min: { x: Math.min(...xs), z: Math.min(...zs) }, max: { x: Math.max(...xs), z: Math.max(...zs) }, top }
}


/** The camera for one view of a house. */
export function refShot(doc: HouseDoc, view: number): RefShot {
  const { min, max, top } = houseBounds(doc)
  const centre = new Vector3((min.x + max.x) / 2, top / 2, (min.z + max.z) / 2)
  const span = Math.max(max.x - min.x, max.z - min.z, top)
  const fit = span / 2 / Math.tan(((OUTSIDE_FOV / 2) * Math.PI) / 180) + span / 2 + 2

  if (view < 4) {
    // Front (+z), right (+x), back, left, each a little from above.
    const azimuth = (view * Math.PI) / 2
    const position = new Vector3().setFromSphericalCoords(fit, OUTSIDE_POLAR, azimuth).add(centre)
    return { position, target: centre, fov: OUTSIDE_FOV }
  }
  if (view === 5) {
    const position = centre.clone().add(new Vector3(0, fit * 1.1, 0.001))
    return { position, target: centre, fov: OUTSIDE_FOV }
  }
  // Inside: standing in the largest ground-floor room, looking across it toward its far side.
  const rooms = roomsFor(doc, GROUND_LEVEL_ID)
  const room = [...rooms].sort((p, q) => Math.abs(signedArea(q.polygon)) - Math.abs(signedArea(p.polygon)))[0]
  if (!room) return { position: centre.clone().setY(EYE_HEIGHT), target: centre.clone().setX(centre.x + 1).setY(EYE_HEIGHT), fov: INSIDE_FOV }
  const xs = room.polygon.map((p) => p.x)
  const zs = room.polygon.map((p) => p.z)
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
  // Stand near one corner of the room's box and look at the opposite one.
  const position = new Vector3(x0 + (x1 - x0) * 0.2, EYE_HEIGHT, z1 - (z1 - z0) * 0.2)
  const target = new Vector3(x1 - (x1 - x0) * 0.2, EYE_HEIGHT * 0.8, z0 + (z1 - z0) * 0.2)
  return { position, target, fov: INSIDE_FOV }
}
