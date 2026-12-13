// v23 (SPEC v23 D1): the site diagram's marks in plan, as pure geometry: a north arrow, the sun's rise and set rays for
// the three days, and the wind arrow. Scene x and z; the layer draws them, and the tests check them.
import type { HouseDoc, Vec2 } from '../../core/types'
import { DECEMBER_SOLSTICE, EQUINOX, JUNE_SOLSTICE, planDirection, sunriseSunset } from './bearings'

/** an arrow: a shaft from tail to tip, and the head's two barbs from the tip */
export interface Arrow {
  tail: Vec2
  tip: Vec2
  barbs: [Vec2, Vec2]
  label: string
  labelAt: Vec2
  color: string
}

export const SUN_COLOR = '#d9a441'
export const WIND_COLOR = '#5b7fa6'
export const NORTH_COLOR = '#3a3632'
/** metres: the sun's rays, the wind arrow and the north arrow */
export const RAY_LENGTH = 6
export const WIND_LENGTH = 8
export const NORTH_LENGTH = 5
const BARB = 0.7
const LABEL_GAP = 1.2

const add = (p: Vec2, d: [number, number], k: number): Vec2 => ({ x: p.x + d[0] * k, z: p.z + d[1] * k })

/** The distance from the lot's centre to its edge, along a unit direction. */
function edgeReach(d: [number, number], hx: number, hz: number): number {
  const reach = [Math.abs(d[0]) > 1e-9 ? hx / Math.abs(d[0]) : Infinity, Math.abs(d[1]) > 1e-9 ? hz / Math.abs(d[1]) : Infinity]
  return Math.min(...reach)
}

/** An arrow whose tip is at `tip`, pointing along `travel` (a unit vector), `length` long. */
function arrow(tip: Vec2, travel: [number, number], length: number, label: string, labelAt: Vec2, color: string): Arrow {
  const back = add(tip, travel, -BARB)
  const perp: [number, number] = [-travel[1], travel[0]]
  return {
    tail: add(tip, travel, -length),
    tip,
    barbs: [add(back, perp, BARB / 2), add(back, perp, -BARB / 2)],
    label,
    labelAt,
    color,
  }
}

export interface SiteDiagram {
  north: Arrow
  /** the sun's rays, sunrise and sunset for each day, outward from the lot's edge */
  sun: Arrow[]
  /** with a street context: the wind arrow, from the wind's side toward the lot */
  wind?: Arrow
}

/** The diagram for a house's site, on the lot as the doc has it. Pure. */
export function siteDiagram(doc: HouseDoc): SiteDiagram {
  const { lot, site } = doc
  const hx = lot.w / 2
  const hz = lot.d / 2
  const north = planDirection(0, site.north)
  // Top right corner of the lot (+x, -z), a little out from it, the north arrow points up the plan.
  const corner: Vec2 = { x: hx + 3, z: -hz - 3 }
  const northTip = add(corner, north, NORTH_LENGTH)
  const diagram: SiteDiagram = {
    north: arrow(northTip, north, NORTH_LENGTH, 'N', add(northTip, north, LABEL_GAP), NORTH_COLOR),
    sun: [],
  }
  const days: [number, string][] = [
    [JUNE_SOLSTICE, 'Jun'],
    [EQUINOX, 'Mar/Sep'],
    [DECEMBER_SOLSTICE, 'Dec'],
  ]
  const centre: Vec2 = { x: 0, z: 0 }
  for (const [day, name] of days) {
    const rise = sunriseSunset(site.latitude, day)
    if (!rise) continue
    for (const [bearing, word] of [
      [rise.sunrise, 'rise'],
      [rise.sunset, 'set'],
    ] as const) {
      const d = planDirection(bearing, site.north)
      const edge = add(centre, d, edgeReach(d, hx, hz))
      const tip = add(edge, d, RAY_LENGTH)
      diagram.sun.push(arrow(tip, d, RAY_LENGTH, `${name} ${word}`, add(tip, d, LABEL_GAP), SUN_COLOR))
    }
  }
  const context = site.context
  if (context) {
    // The wind comes FROM its bearing: the arrow travels the other way, toward the lot.
    const from = planDirection(context.wind, site.north)
    const travel: [number, number] = [-from[0], -from[1]]
    const tip = add(centre, from, edgeReach(from, hx, hz) + 1)
    const tail = add(tip, from, WIND_LENGTH)
    diagram.wind = arrow(tip, travel, WIND_LENGTH, 'Wind', add(tail, from, LABEL_GAP), WIND_COLOR)
  }
  return diagram
}
