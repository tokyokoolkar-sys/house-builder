// v53 (SPEC v53 rule 26): where the poles of a tight street's wires stand: one line of them along the far side of each road,
// each where two lots meet, one pole shared where two lines cross.
import type { StreetSide } from '../../core/types'
import type { Box, Facing } from './street'

export interface WirePole {
  x: number
  z: number
}

/** The poles along one road, in order; `facing` is the way from them to the road's middle. */
export interface WireLine {
  side: StreetSide
  facing: Facing
  poles: WirePole[]
}

/** about how far apart they stand, and the nearest two may be */
const SPACING = 21
const NEAREST = 9
/** how far inside the road's reserve they stand, and inside the end of the map */
const INSET = 0.4

const FACING: Record<StreetSide, Facing> = { top: 0, right: 270, bottom: 180, left: 90 }

export interface WiredRoad {
  side: StreetSide
  /** the road with its sidewalks */
  box: Box
  /** where the lots on its far side meet, along it */
  joints: readonly number[]
}

/** The lines of poles of every road. */
export function wireLines(roads: readonly WiredRoad[], extent: Box): WireLine[] {
  const level = (side: StreetSide) => side === 'top' || side === 'bottom'
  /** the line's own place: z for a road along x, x for one along z */
  const lineOf = ({ side, box }: WiredRoad) => (side === 'top' ? box.minZ + INSET : side === 'bottom' ? box.maxZ - INSET : side === 'left' ? box.minX + INSET : box.maxX - INSET)
  return roads.map((road) => {
    const { side, joints } = road
    const along = level(side)
    const [from, to] = along ? [extent.minX + INSET, extent.maxX - INSET] : [extent.minZ + INSET, extent.maxZ - INSET]
    const crossing = roads.filter((other) => level(other.side) !== along)
    const inRoad = (at: number) => crossing.some(({ box }) => at > (along ? box.minX : box.minZ) + 1e-6 && at < (along ? box.maxX : box.maxZ) - 1e-6)
    const corners = crossing.map(lineOf).filter((at) => at >= from - 1e-6 && at <= to + 1e-6)
    const ends = [from, to].filter((end) => !inRoad(end) && corners.every((corner) => Math.abs(corner - end) >= NEAREST))
    const fixed = [...corners, ...ends].sort((a, b) => a - b)
    const stops = fixed.flatMap((start, i) => {
      if (i === fixed.length - 1) return [start]
      const end = fixed[i + 1]
      const count = Math.max(1, Math.round((end - start) / SPACING))
      const between: number[] = []
      for (let k = 1; k < count; k += 1) {
        const wanted = start + ((end - start) * k) / count
        const free = joints.filter((at) => !inRoad(at) && at - (between[between.length - 1] ?? start) >= NEAREST && end - at >= NEAREST)
        if (free.length > 0) between.push(free.reduce((best, at) => (Math.abs(at - wanted) < Math.abs(best - wanted) ? at : best)))
      }
      return [start, ...between]
    })
    const line = lineOf(road)
    return { side, facing: FACING[side], poles: stops.map((at) => (along ? { x: at, z: line } : { x: line, z: at })) }
  })
}

/** One lamp for every pole: a shared one's hangs over the road that comes first. */
export function wireLamps(lines: readonly WireLine[]): { x: number; z: number; facing: Facing }[] {
  const lamps: { x: number; z: number; facing: Facing }[] = []
  for (const { facing, poles } of lines) for (const { x, z } of poles) if (!lamps.some((lamp) => Math.hypot(lamp.x - x, lamp.z - z) < 0.01)) lamps.push({ x, z, facing })
  return lamps
}
