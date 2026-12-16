// v36 (SPEC v36 rule 12): the card's soft hints. The face's compass direction from the site, a line for a shade preset
// on a poor face, and "Hard to build" for brick turned or pushed too far. Never blocking. Pure.
import type { Facade, FacadePattern, Side, Site, Wall } from '../../../core/types'
import { compassName } from '../../sitediagram/bearings'
import { arcLength, leftNormalAt } from '../../walls/arc'
import { isShadePreset } from './presets'

/** Brick turned further than this either way is hard to lay, degrees. */
export const BRICK_TURN_MAX = 20
/** A shade member counts as laid one way when it is this many times longer that way than the other. */
const LONG = 3

/**
 * The compass bearing a wall side faces (its outward normal at the wall's middle), degrees from true north toward east,
 * [0, 360). The site's north is the bearing of true north clockwise from plan -z, so a plan bearing less north is true.
 */
export function faceBearing(wall: Pick<Wall, 'a' | 'b' | 'bulge'>, side: Side, north: number): number {
  const left = leftNormalAt(wall, arcLength(wall) / 2)
  const out = side === 'left' ? left : { x: -left.x, z: -left.z }
  // Clockwise from plan -z: (sin θ, -cos θ).
  const plan = (Math.atan2(out.x, -out.z) * 180) / Math.PI
  const bearing = (((plan - north) % 360) + 360) % 360
  return Math.abs(bearing - 360) < 1e-9 ? 0 : bearing
}

/** The face's point of the compass, of eight: "N", "NE", … */
export const faceCompass = (wall: Pick<Wall, 'a' | 'b' | 'bulge'>, side: Side, site: Site): string => compassName(faceBearing(wall, side, site.north), 8)

/** The way a shade layer's members run: vertical (fins, slats, louvres ↕), horizontal (rods, louvres ↔), or neither. */
export function shadeLie(facade: Facade): 'vertical' | 'horizontal' | null {
  if (facade.kind === 'louvreV') return 'vertical'
  if (facade.kind === 'louvreH') return 'horizontal'
  if (facade.kind !== 'pattern' || !facade.pattern || !isShadePreset(facade)) return null
  const parts = facade.pattern.cell.parts
  if (!parts.length) return null
  const across = Math.max(...parts.map((p) => p.sx))
  const up = Math.max(...parts.map((p) => p.sy))
  return up >= across * LONG ? 'vertical' : across >= up * LONG ? 'horizontal' : null
}

/** The sun side's point: south in the northern hemisphere, north in the southern; none on the equator. */
export const sunSide = (latitude: number): 'S' | 'N' | null => (latitude > 0 ? 'S' : latitude < 0 ? 'N' : null)

/** One line for a shade layer on a poor face, or null (rule 12). */
export function shadeHint(facade: Facade, compass: string, latitude: number): string | null {
  const lie = shadeLie(facade)
  if (lie === 'horizontal' && (compass === 'E' || compass === 'W')) return `${compass === 'E' ? 'East' : 'West'} face: vertical fins suit`
  if (lie === 'vertical' && compass === sunSide(latitude)) return 'Sun side: horizontal shading suits'
  return null
}

/** The most a property's rules can add up to, either way (rules on one property add). */
const reach = (pattern: FacadePattern, property: 'turn' | 'push', pick: (min: number, max: number) => number) =>
  pattern.rules.filter((rule) => rule.property === property).reduce((sum, rule) => sum + pick(rule.min, rule.max), 0)

/** "Hard to build" lines for a pattern with a brick part (rule 12): turned past ±20°, or pushed past half the cell's depth. */
export function buildHints(pattern: FacadePattern): string[] {
  if (!pattern.cell.parts.some((part) => part.material.kind === 'brick')) return []
  const out: string[] = []
  const turn = reach(pattern, 'turn', (min, max) => Math.max(Math.abs(min), Math.abs(max)))
  if (turn > BRICK_TURN_MAX + 1e-9) out.push(`Hard to build: brick turned past ${BRICK_TURN_MAX}°`)
  const push = reach(pattern, 'push', (min, max) => Math.max(min, max))
  if (push > pattern.cell.d / 2 + 1e-9) out.push('Hard to build: brick pushed out past half the cell depth')
  return out
}

/** Every hint line for a side's layer, the compass line first: "Faces SW". */
export function facadeHints(facade: Facade, wall: Pick<Wall, 'a' | 'b' | 'bulge'>, side: Side, site: Site): { compass: string; lines: string[] } {
  const compass = faceCompass(wall, side, site)
  const shade = shadeHint(facade, compass, site.latitude)
  return { compass, lines: [...(shade ? [shade] : []), ...(facade.pattern ? buildHints(facade.pattern) : [])] }
}
