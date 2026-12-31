// v57 (SPEC v57 rule 8): what the ghost of an opening is made of: the whole hole in its own outline, and over it all that gives the thing
// its look. Pure.
import type { GlassUnit, HouseDoc, Id, Opening, OpeningSpec, Wall } from '../../core/types'
import { wallSides } from '../../core/wallFaces'
import { runOf } from './alongRun'
import { cornerCuts, type CornerCut } from './corner'
import { endsAtCorners, SAME } from './cornerEnd'
import { holePart, openingParts, openingSite, type OpeningPart, type Slides } from './openingModel'
import { drawnParts } from './slidingDoor'

/** What a ghost's look goes by, and not where it stands. */
export interface GhostOf {
  spec: OpeningSpec
  flip: boolean
  depth?: Opening['depth']
  wall: Pick<Wall, 'thickness' | 'offset'>
  unit?: GlassUnit
  corners?: readonly CornerCut[]
  /** the wall has its hole already: a held handle's. Else it is whole, and hides all that does not stand out of its faces */
  cut: boolean
  /** v57: drawn as a sliding door's panels or a glass door's leaves (slidingDoor.ts) */
  slides?: Slides
}

export interface GhostLook {
  /** all of the hole, shaded */
  hole: OpeningPart
  parts: OpeningPart[]
}

/** How far a part stands out of a wall that is whole: a leaf less than the frame round it. */
const PROUD = { frame: 0.02, leaf: 0.01, glass: 0.02, steel: 0.02 }

/** The part reaching out of both faces of the wall, wherever in it it stands. */
function throughWall(part: OpeningPart, wall: GhostOf['wall']): OpeningPart {
  // The handles say on which face the leaf hangs and stand out as they are; a spacer is seen in a hole only.
  if (part.material === 'brass' || part.material === 'spacer') return part
  const { left, right } = wallSides(wall)
  const [x, y, z] = part.position
  const [width, height, depth] = part.size
  const proud = PROUD[part.material]
  const from = Math.min(z - depth / 2, -left - proud)
  const to = Math.max(z + depth / 2, right + proud)
  const middle = (from + to) / 2
  // A mitre goes on in its own plane: its ends move with the middle they are laid out from.
  const [start, end] = (part.slant ?? [0, 0]).map((slope) => slope * (middle - z))
  return { ...part, size: [width + end - start, height, to - from], position: [x + (start + end) / 2, y, middle] }
}

/**
 * v57 (SPEC v57 rule 46): the parts of a ghost in a wall that is whole. Each handle is out on the leaf or panel it stands on: its back at
 * the wall's face and out by what that part stands out by. A pull bar is out of its panel's outer face; the rails are in the floor and
 * are left out. Parts that come out the same box are kept once.
 */
function throughWalls(parts: readonly OpeningPart[], wall: GhostOf['wall'], flip: boolean): OpeningPart[] {
  const face = flip ? 1 : -1
  const { left, right } = wallSides(wall)
  // Two leaves, or panels that part in the middle, look the same turned round: there only the handles on the face the door hangs on show it.
  const handles = parts.filter(({ side }) => side !== undefined)
  const even = handles.every((a) => handles.some((b) => b.side === a.side && Math.abs(a.position[0] + b.position[0]) < 1e-6))
  // A lever stands on a leaf, or on the frame of a leaf of glass, which comes out as far as any frame.
  const under = parts.some(({ material }) => material === 'leaf') ? PROUD.leaf : PROUD.frame
  const out: OpeningPart[] = []
  for (const part of parts) {
    if (part.over) continue
    let next: OpeningPart
    if (part.side !== undefined) {
      if (even && part.side !== face) continue
      const proud = part.material === 'brass' ? under : PROUD.frame
      const z = (part.side === 1 ? right : -left) + part.side * proud
      next = { ...part, position: [part.position[0], part.position[1], z] }
    } else if (part.material === 'steel') {
      continue
    } else {
      next = throughWall(part, wall)
    }
    // Drawn twice, a box that is seen through shows as a darker strip.
    if (!out.some((part) => sameBox(part, next))) out.push(next)
  }
  return out
}

/** The same box of the same material, to a micrometre: the uprights of two panels that lie on each other differ by a rounding error. */
const sameBox = (a: OpeningPart, b: OpeningPart): boolean =>
  a.material === b.material && a.size.every((v, i) => Math.abs(v - b.size[i]) < 1e-6) && a.position.every((v, i) => Math.abs(v - b.position[i]) < 1e-6)

/** A bare hole has no parts: a thin rim shows where it will be, none along the floor. */
function rimOf(spec: OpeningSpec, flip: boolean, site: ReturnType<typeof openingSite>): OpeningPart[] {
  const rim = openingParts({ ...spec, fill: 'glass', style: 'modern', panes: { across: 1, down: 1 } }, flip, site).filter(({ material }) => material === 'frame')
  const isThreshold = ({ size, position }: OpeningPart) => size[0] > size[1] && position[1] - size[1] / 2 <= -spec.height / 2 + 1e-6
  return spec.sill > 0 ? rim : rim.filter((part) => !isThreshold(part))
}

export function ghostLook({ spec, flip, depth, wall, unit, corners, cut, slides = false }: GhostOf): GhostLook {
  const site = openingSite(wall, { depth })
  // v34: with the unit the opening has or will get, so its bars and spacers are as placed (SPEC v34 rules 5, 6, 9).
  const own = spec.fill === 'none' ? rimOf(spec, flip, site) : drawnParts(spec, flip, slides, site, corners, unit).filter(({ material }) => material !== 'glass')
  const plain = holePart(spec, site)
  // At a corner it goes on to the mitre, as the rail over it does.
  const rail = corners?.length ? own.reduce((a, b) => (b.position[1] > a.position[1] ? b : a)) : null
  const hole: OpeningPart = rail ? { ...plain, size: [rail.size[0], plain.size[1], plain.size[2]], position: [rail.position[0], plain.position[1], plain.position[2]], slant: rail.slant } : plain
  return cut ? { hole, parts: own } : { hole: throughWall(hole, wall), parts: throughWalls(own, wall, flip) }
}

const NO_CUTS: ReadonlyMap<Id, CornerCut[]> = new Map()

/** The mitres of these openings, in the house as it is with them in it. */
export function ghostCorners(doc: HouseDoc, openings: readonly Opening[]): ReadonlyMap<Id, CornerCut[]> {
  const atEnd = (opening: Opening) => {
    if (opening.fill !== 'glass' || !endsAtCorners(opening)) return false
    const run = runOf(doc, opening)
    const near = (end: number | undefined, side: 1 | -1) => end !== undefined && Math.abs(opening.offset + (side * opening.width) / 2 - end) <= 2 * SAME
    return near(run[0]?.from, -1) || near(run.at(-1)?.to, 1)
  }
  // Every corner window of the house is read for it: only where there can be one.
  if (!openings.some(atEnd)) return NO_CUTS
  return cornerCuts({ ...doc, openings: { ...doc.openings, ...Object.fromEntries(openings.map((opening) => [opening.id, opening])) } })
}
