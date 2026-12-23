// v52: the trees of the street's gardens, grown as the house's own are, in fewer and larger leaves (SPEC v52 rule 16).
import type { BufferGeometry } from 'three'
import { mixSeed } from '../../core/random'
import type { PlantShape } from '../../core/types'
import { NATURAL_SIZES } from '../plants/naturalSizes'
import { plantBody } from '../plants/plantBody'
import { plantGeometry, STREET_WEIGHT } from '../plants/plantGeometry'
import { TREE_SIZES, type GardenTree, type Street } from '../site/street'

/** the shapes a garden's trees have, some oftener than others */
const SHAPES: Record<GardenTree['kind'], readonly PlantShape[]> = {
  tree: ['broad', 'broad', 'broad', 'stems', 'stems', 'spreading', 'conifer'],
  'small-tree': ['broad', 'stems', 'stems', 'column'],
}
const HEIGHTS: Record<GardenTree['kind'], number> = { tree: 6, 'small-tree': 3 }
/** Each shape stands along the street as so many plants, each turned one of four ways: no two are seen to be one. */
const DIFFERENT = 8
/** The plants grown so far, kept for as long as the page is open: 4 MB for a street, and every street has the same ones. */
const grown = new Map<string, BufferGeometry>()

export interface StreetPlant {
  geometry: BufferGeometry
  x: number
  z: number
  /** about the vertical, radians: whole quarters, so a tree keeps within the square it was given */
  turn: number
}

/** Every garden tree of the street, each from its own place. */
export function gardenPlants(street: Pick<Street, 'lots'>): StreetPlant[] {
  return street.lots.flatMap((lot) =>
    lot.trees.map(({ kind, x, z }) => {
      const pick = mixSeed(Math.round(x * 100), Math.round(z * 100))
      const form = SHAPES[kind][pick % SHAPES[kind].length]
      const which = (pick >>> 8) % DIFFERENT
      const key = `${kind} ${form} ${which}`
      let geometry = grown.get(key)
      if (!geometry) {
        const [across, high] = NATURAL_SIZES[form]
        // As tall as its kind, or as wide as its place in the garden allows.
        const width = Math.min(TREE_SIZES[kind], (across / high) * HEIGHTS[kind])
        const spec = { form, seed: mixSeed(which, SHAPES[kind].indexOf(form)), width, depth: width, height: (width / across) * high, weight: STREET_WEIGHT }
        geometry = plantGeometry(plantBody(spec))
        grown.set(key, geometry)
      }
      return { geometry, x, z, turn: ((pick >>> 16) % 4) * (Math.PI / 2) }
    }),
  )
}
