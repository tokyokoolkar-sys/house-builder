// v45 (SPEC v45 P2): a dev-only bridge for the taste check before the street's own phases. Today's neighbours (v23's
// rows) are drawn by the house module: each footprint becomes the house's room, facing its road, its style, roof and
// variant drawn from its index and the street's seed. Phase A replaces it with lots along the streets.
import { seededRandom, type Neighbour } from '../../site/street'
import { generateHouse, type HouseSpec } from './house'
import type { PlacedHouse } from './houseGeometry'
import { randomTools } from './parts'
import { HOUSE_STYLES, type HouseStyle } from './styles'

const STYLES = Object.keys(HOUSE_STYLES) as HouseStyle[]

/** `?houses=new` in a dev build */
export const previewHousesWanted = (search: string = globalThis.location?.search ?? ''): boolean =>
  import.meta.env.DEV && new URLSearchParams(search).get('houses') === 'new'

/** The facing that turns a house's front to our lot: the top row (z < 0) faces +z, the bottom -z, the left +x, the right -x. */
export const facingOf = (n: Neighbour): PlacedHouse['facing'] => (n.turn === 0 ? (n.cz < 0 ? 0 : 180) : n.cx < 0 ? 90 : 270)

/** Today's neighbours as module houses, in order; a footprint too small for any house is left out. */
export function previewHouses(neighbours: readonly Neighbour[], seed: number): PlacedHouse[] {
  const placed: PlacedHouse[] = []
  neighbours.forEach((n, i) => {
    const r = randomTools(seededRandom((seed * 7919 + i * 104729) >>> 0))
    const style = STYLES[(seed + i) % STYLES.length]
    const def = HOUSE_STYLES[style]
    const spec: HouseSpec = { style, roof: r.pick(def.roofs), variant: r.pick(def.variants), seed: Math.floor(r.range(0, 2 ** 31)) }
    const house = generateHouse(spec, { w: n.w, d: n.d })
    if (house) placed.push({ parts: house.parts, x: n.cx, z: n.cz, facing: facingOf(n) })
  })
  return placed
}
