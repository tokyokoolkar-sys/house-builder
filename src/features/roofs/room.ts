// "Roof this room", and the shape of a new roof however it was made.
import { signedArea } from '../../core/geometry'
import type { Id, RoofShape, Vec2 } from '../../core/types'
// The arc helpers and the room type from their own modules, not the walls index: the settle reads this (v49).
import { arcLength as curveLength, pointAt as curvePointAt } from '../walls/arc'
import type { Room } from '../walls/rooms'
import { edgeOf, pointInPolygon } from './outline'
import { DEFAULT_FINISH } from '../../core/finishes'
import { asMansard } from './mansard'
import type { FloorShape } from '../../core/types'
import { floorOutline, resolvedFloor } from '../floors/floorOutline'

/** The room under the point; where rooms nest, the smallest. */
export function roomAt(point: Vec2, rooms: readonly Room[]): Room | null {
  const under = rooms.filter((room) => pointInPolygon(point, room.polygon))
  under.sort((p, q) => Math.abs(signedArea(p.polygon)) - Math.abs(signedArea(q.polygon)))
  return under[0] ?? null
}

/**
 * v42 (SPEC v42 R7): what Room mode roofs at a point: the room under it; else a floor or platform of the level under it
 * (where floors overlap, the smallest), its own outline with its bends, as a roof can take it. `key` names which.
 */
export function roofTargetAt(point: Vec2, rooms: readonly Room[], floors: readonly FloorShape[]): { key: string; outline: Room['outline'] } | null {
  const room = roomAt(point, rooms)
  if (room) return { key: `room:${room.id}`, outline: roofOutlineOfRoom(room.outline) }
  const under = floors.filter((f) => pointInPolygon(point, floorOutline(f)))
  under.sort((p, q) => Math.abs(signedArea(floorOutline(p))) - Math.abs(signedArea(floorOutline(q))))
  const floor = under[0]
  return floor ? { key: `floor:${floor.id}`, outline: floorRoofOutline(floor) } : null
}

/** v42 (SPEC v42 R7): a floor's outline, bends included, in a form a roof can take; v46, its curves through Smooth points as arcs of their own. */
export const floorRoofOutline = (floor: FloorShape): Room['outline'] => roofOutlineOfRoom(resolvedFloor(floor))

/**
 * A copy of the room's outline in a form a roof can take. A half-circle room is
 * 2 corners with one straight edge, which a roof cannot be, so that edge gets a
 * corner in its middle.
 */
export function roofOutlineOfRoom({ nodes, bulges }: Room['outline']): Room['outline'] {
  const copy = {
    nodes: nodes.map((p) => ({ x: p.x, z: p.z })),
    bulges: [...bulges],
  }
  const straight = copy.bulges.indexOf(0)
  if (copy.nodes.length !== 2 || straight < 0) return copy
  const edge = edgeOf(copy.nodes, copy.bulges, straight)
  copy.nodes.splice(straight + 1, 0, curvePointAt(edge, curveLength(edge) / 2))
  copy.bulges.splice(straight + 1, 0, 0)
  return copy
}

/**
 * Finishes are not chosen in the tool: a new roof gets the default ones, set later in its card.
 * The tool has one overhang, which every edge of the new roof starts with.
 */
export type NewRoofChoices = Omit<RoofShape, 'id' | 'nodes' | 'bulges' | 'slopes' | 'ends' | 'overhangs'> & { overhang: number }

export function newRoof(id: Id, outline: { nodes: readonly Vec2[]; bulges: readonly number[] }, choices: NewRoofChoices): RoofShape {
  const { levelId, style, pitchDeg, pitchDegB, ridgeAlongFirstEdge, overhang, baseOffset, slabThickness } = choices
  const roof: RoofShape = {
    id,
    levelId,
    nodes: outline.nodes.map((p) => ({ x: p.x, z: p.z })),
    bulges: [...outline.bulges],
    style,
    pitchDeg,
    // a cone has the one pitch
    pitchDegB: style === 'cone' ? pitchDeg : pitchDegB,
    ridgeAlongFirstEdge,
    overhangs: outline.nodes.map(() => overhang),
    baseOffset,
    slabThickness,
    slopes: DEFAULT_FINISH.slopes(style === 'flat'),
    ends: DEFAULT_FINISH.ends(style === 'flat'),
  }
  // v17: a new mansard starts at its own pitches and break, its overhangs held small (SPEC v17 rule 11).
  return style === 'mansard' ? asMansard(roof) : roof
}
