// v51 (SPEC v51 rule 12): what the sun rays need to know of the house and its sun, told by SunSky.tsx and read by the
// rays (raysGPU.ts) as they draw. Plain: nothing is drawn again because of it.
import type { RefObject } from 'react'
import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2, type DirectionalLight, type Object3D } from 'three'
import { levelBase } from '../../core/levels'
import { pickOf } from '../../core/pick'
import { useHouse } from '../../core/store'
import { useSkyNow } from '../../core/sunSettings'
import type { HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { roomsFor } from '../../features/walls/useRooms'
import { smooth } from '../sky/sunLight'

export const SUNLIT: {
  sun: DirectionalLight | null
  /** v53: the light whose shadow is the street's (sky/streetShadow.ts) */
  street: DirectionalLight | null
  /** the group the house is drawn in */
  house: RefObject<Object3D | null> | null
  /** goes up each time something of the house moved, came or went */
  changes: number
} = { sun: null, street: null, house: null, changes: 0 }

/** by eye: more than this at Golden hour washes a room orange and tints what is seen out of its windows */
const AT_NOON = 0.012
const AT_GOLDEN = 0.022

/** How strongly air shows the sun: a little by day, most when it is low; none under cloud, or once it is down (the light is then the moon's). */
export function rayStrength(elevation: number, overcast: boolean): number {
  if (overcast || elevation <= 0) return 0
  return AT_NOON + (AT_GOLDEN - AT_NOON) * (1 - smooth(12, 32, elevation))
}

/** The rays' strength now: in Walk only. */
export function useRayStrength(): number {
  const latitude = useHouse((s) => s.doc.site.latitude)
  const north = useHouse((s) => s.doc.site.north)
  const walking = useUI((s) => s.cameraMode === 'walk')
  const { elevation, overcast } = useSkyNow({ latitude, north })
  return walking ? rayStrength(elevation, overcast) : 0
}

/** Whether this can be over a room: a tree's crown is no roof, nor is anything of the street. */
export function covers(object: Object3D): boolean {
  const tag = pickOf(object)
  if (tag && 'selection' in tag && tag.selection.kind === 'furniture') return false
  for (let at: Object3D | null = object; at; at = at.parent) if (at.userData.scenery) return false
  return true
}

/** Every room's floor, flat, each at its level's height, the lowest drawn last; null without a room. */
export function roomFloors(doc: HouseDoc): BufferGeometry | null {
  const at = doc.levels.flatMap(({ id }) => roomsFor(doc, id).map((room) => ({ y: levelBase(doc, id), polygon: room.polygon })))
  const corners = at.sort((a, b) => b.y - a.y).flatMap(({ y, polygon }) =>
    ShapeUtils.triangulateShape(polygon.map((p) => new Vector2(p.x, p.z)), []).flatMap((triangle) => triangle.flatMap((i) => [polygon[i].x, y, polygon[i].z])),
  )
  return corners.length ? new BufferGeometry().setAttribute('position', new Float32BufferAttribute(corners, 3)) : null
}
