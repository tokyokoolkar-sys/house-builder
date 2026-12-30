// v57: a street as it is drawn, all its shapes with it. One press took a tenth of a second, and the first one of a visit nearly a
// whole one: so it is made a step at a time while what stood there before is still drawn (StreetLayer), and is the same to the last
// plant as one that is made at once.
import type { BufferGeometry, Texture } from 'three'
import { LOT_DEFAULT } from '../../core/constants'
import type { Steps } from '../../core/steps'
import type { Lot, StreetContext } from '../../core/types'
import { textureMean } from '../../scene/gi/albedo'
import { BANDS } from '../../scene/groundBands'
import { speckleTexture } from '../../scene/textures'
import { type Street, streetSteps } from '../site/street'
import { gardenSteps, type StreetPlant } from './gardenPlants'
import { litNeighbours, type NeighbourGeometry, neighbourSteps, planGeometry, type PlacedNeighbour } from './neighbours/neighbourGeometry'
import { lightPoles } from './poles'
import { bandGeometry, groundAround, KERB_HEIGHT, streetSurfaces, type Surfaces } from './streetGeometry'
import { lampHeads, lampLight, litGround } from './streetNight'
import { wireGeometry, wirePoles } from './wires'

export interface MadeStreet {
  lot: Lot
  street: Street
  surfaces: Surfaces
  /** the ground round the lot, a mesh for each of its bands */
  ground: BufferGeometry[]
  houses: NeighbourGeometry & { poles: BufferGeometry }
  wires: { cables: BufferGeometry; threads: BufferGeometry } | null
  plants: StreetPlant[]
}

const neighboursOf = (street: Street): PlacedNeighbour[] => street.lots.map(({ neighbour, seed, facing }) => ({ ...neighbour, seed, facing }))

const speckles: Texture[] = []
/** The Diorama's speckles at the scale of a street's ground. Every street has the same ones, and they are kept for as long as the page is open. */
export function groundMap(i: number): Texture {
  const { base, flecks, count } = BANDS[i]
  return (speckles[i] ??= speckleTexture({ base, flecks, count, fleckSize: i === 0 ? 2.4 : 7, repeat: [1, 1], seed: 11 + i }))
}

function groundBands(lot: Lot, street: Street, surfaces: Surfaces): BufferGeometry[] {
  const pieces = groundAround(lot, street.extent)
  return BANDS.map((band, i) => {
    const [u, v] = band.repeat
    const top = -BANDS.slice(0, i).reduce((sum, above) => sum + above.thickness, 0)
    const perMetre: [number, number] = [u / LOT_DEFAULT, v / LOT_DEFAULT]
    // As the Diorama's: the grass repeats per metre both ways, the soil once (v) up its thickness. The top band starts
    // under the carriageway, the grass and the skirts closing it (SPEC v45 C4).
    if (i === 0) return bandGeometry(pieces, top, top - band.thickness, perMetre, (v * lot.d) / LOT_DEFAULT, { boxTop: -KERB_HEIGHT, grass: surfaces.grass, skirts: surfaces.skirts })
    return bandGeometry(pieces, top, top - band.thickness, perMetre, v)
  })
}

export function* madeSteps(lot: Lot, context: StreetContext): Steps<MadeStreet> {
  const street = yield* streetSteps(lot, context)
  const surfaces = streetSurfaces(lot, street)
  yield
  const ground = groundBands(lot, street, surfaces)
  yield
  for (const i of BANDS.keys()) {
    groundMap(i)
    yield
  }
  // Bounced light asks for their mean colours, and keeps them. In the picture a first street shows in, that waited for its shaders: 0.9 s.
  for (const i of BANDS.keys()) {
    textureMean(groundMap(i))
    yield
  }
  const neighbours = yield* neighbourSteps(neighboursOf(street))
  yield
  const wired = street.wires.length > 0
  const poles = planGeometry(wired ? wirePoles(street.wires) : lightPoles(street.lights))
  const wires = wired ? wireGeometry(street.wires) : null
  yield
  const plants = yield* gardenSteps(street)
  return { lot, street, surfaces, ground, houses: { ...neighbours, poles }, wires, plants }
}

const nightParts = ({ street, surfaces }: MadeStreet) => {
  const light = lampLight(street)
  const { carriage, sidewalk, kerb, grass, driveways } = surfaces
  return {
    windows: litNeighbours(neighboursOf(street)),
    heads: lampHeads(street),
    ground: light && litGround([carriage, sidewalk, kerb, ...grass], light),
    driveways: light && litGround([driveways], light),
    light,
  }
}
const nights = new WeakMap<MadeStreet, ReturnType<typeof nightParts>>()
/** What is lit of it once the sun is down: made when it is first asked for, and kept with it. */
export function nightOf(made: MadeStreet): ReturnType<typeof nightParts> {
  const parts = nights.get(made) ?? nightParts(made)
  nights.set(made, parts)
  return parts
}

/** Lets go of all of it but the plants and the speckles, which every street has the same. */
export function disposeStreet(made: MadeStreet): void {
  const { carriage, sidewalk, kerb, driveways } = made.surfaces
  const night = nights.get(made)
  nights.delete(made)
  const own = [carriage, sidewalk, kerb, driveways, ...made.ground, ...Object.values(made.houses), ...Object.values(made.wires ?? {}), night?.windows, night?.heads, night?.ground, night?.driveways, night?.light?.map]
  own.forEach((one) => one?.dispose())
}
