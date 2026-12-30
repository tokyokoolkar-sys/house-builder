// v52: the trees of the street's gardens, grown as the house's own are, in fewer and larger leaves (SPEC v52 rule 16).
import type { BufferGeometry } from 'three'
import { mixSeed } from '../../core/random'
import { atOnce, type Steps } from '../../core/steps'
import type { PlantForm } from '../plants/grow'
import { NATURAL_SIZES } from '../plants/naturalSizes'
import { plantBody } from '../plants/plantBody'
import { plantGeometry, STREET_WEIGHT } from '../plants/plantGeometry'
import type { Street, StreetLot } from '../site/street'
import { FRUIT_TREE, HEDGE, LAWN_TREE, TALL_TREE, type HousePlant } from './neighbours/neighbour'
import { placed } from './neighbours/neighbourGeometry'

type Kind = HousePlant['kind'] | 'street-tree'
/**
 * the shapes each kind of plant has, some oftener than others; how high it grows; the widest it may be; how deep, of a
 * piece of hedge; and whether a street has so many of them that each is drawn in the fewest leaves
 */
const KINDS: Record<Kind, { shapes: readonly PlantForm[]; high: number; across: number; deep?: number; many?: true }> = {
  'street-tree': { shapes: ['broad'], high: 5.5, across: 2.9 },
  'garden-tree': { shapes: ['broad', 'stems'], high: 4, across: 2.8 },
  'lawn-tree': { shapes: ['broad', 'broad', 'broad', 'stems', 'conifer'], high: 6.5, across: LAWN_TREE },
  'tall-tree': { shapes: ['broad', 'broad', 'conifer', 'stems'], high: 8.6, across: TALL_TREE },
  'fruit-tree': { shapes: ['broad'], high: 3.8, across: FRUIT_TREE, many: true },
  shrub: { shapes: ['loose', 'loose', 'flowering'], high: 1.3, across: 1.4 },
  'bed-shrub': { shapes: ['loose', 'clipped', 'loose', 'flowering'], high: 0.95, across: 1 },
  'front-shrub': { shapes: ['stems', 'column', 'stems'], high: 2.4, across: 1.2 },
  'tub-shrub': { shapes: ['loose', 'clipped'], high: 0.8, across: 0.8 },
  pot: { shapes: ['loose', 'clipped', 'grass'], high: 0.5, across: 0.42 },
  hedge: { shapes: ['hedge'], high: HEDGE.high, across: HEDGE.long, deep: HEDGE.deep, many: true },
  'short-hedge': { shapes: ['hedge'], high: HEDGE.high, across: HEDGE.short, deep: HEDGE.deep, many: true },
}
/** Each shape stands along the street as so many plants, each turned one of four ways: no two are seen to be one. */
const DIFFERENT = 8
/** The plants grown so far, kept for as long as the page is open: 4 MB for a street, and every street has the same ones. */
const grown = new Map<string, BufferGeometry>()

export interface StreetPlant {
  geometry: BufferGeometry
  x: number
  y: number
  z: number
  /** about the vertical, radians: whole quarters, so a tree keeps within the square it was given */
  turn: number
}

/** The plant of a kind that stands at a place: the same one there every time; a piece of hedge goes along the front of a lot that is `facing` so. */
function* plantAt(kind: Kind, x: number, z: number, y = 0, facing: StreetLot['facing'] = 0): Steps<StreetPlant> {
  const { shapes, high: most, across: widest, deep, many } = KINDS[kind]
  const pick = mixSeed(Math.round(x * 100), Math.round(z * 100))
  const form = shapes[pick % shapes.length]
  const which = (pick >>> 8) % DIFFERENT
  const key = `${kind} ${form} ${which}`
  let geometry = grown.get(key)
  if (!geometry) {
    const [across, high] = NATURAL_SIZES[form]
    // As tall as its kind, or as wide as its place allows.
    const width = Math.min(widest, (across / high) * most)
    const size = deep ? { width: widest, depth: deep, height: most } : { width, depth: width, height: (width / across) * high }
    const spec = { form, seed: mixSeed(which, shapes.indexOf(form)), ...size, weight: many ? 'light' as const : STREET_WEIGHT }
    const body = plantBody(spec)
    yield
    geometry = plantGeometry(body)
    grown.set(key, geometry)
  }
  // of a hedge the way along, or back
  const quarters = deep ? facing / 90 + 2 * ((pick >>> 16) % 2) : (pick >>> 16) % 4
  return { geometry, x, y, z, turn: (quarters % 4) * (Math.PI / 2) }
}

/** Every plant of the street, each from its own place: in the gardens, in the tubs, and the trees on the sidewalks. */
export const gardenPlants = (street: Pick<Street, 'lots' | 'trees'>): StreetPlant[] => atOnce(gardenSteps(street))

/** The same a plant at a time: the first street of a visit grows some seventy of them. */
export function* gardenSteps(street: Pick<Street, 'lots' | 'trees'>): Steps<StreetPlant[]> {
  const plants: StreetPlant[] = []
  for (const { neighbour, facing } of street.lots)
    for (const plant of neighbour.house.plants) {
      plants.push(yield* plantAt(plant.kind, ...placed({ ...neighbour, facing }, plant.x, plant.z), plant.y, facing))
      yield
    }
  for (const { x, z } of street.trees) {
    plants.push(yield* plantAt('street-tree', x, z))
    yield
  }
  return plants
}
