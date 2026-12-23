// v52: a plant's drawn body (SPEC v52), in the piece's frame as every kind's (see massing.ts): bottom at y = 0, centred
// on x and z, inside the w × d × h box. It is grown (features/plants) from its shape and its seed.
import type { BufferGeometry } from 'three'
import type { Furniture } from '../../../core/types'
import { plantBody } from '../../plants/plantBody'
import { GARDEN_WEIGHT, plantGeometry } from '../../plants/plantGeometry'
import { planterBody } from '../../plants/plantParts'
import { plantForm, plantSeed } from '../plantShapes'

export type PlantInput = Pick<Furniture, 'kind' | 'width' | 'depth' | 'height'> & Partial<Pick<Furniture, 'id' | 'shape' | 'seed'>>

/** The drawn body of a plant of the house. */
export function buildPlantGeometry(piece: PlantInput): BufferGeometry {
  const { kind, width, depth, height } = piece
  const spec = { form: plantForm(piece), seed: plantSeed(piece), width, depth, height, weight: GARDEN_WEIGHT }
  return plantGeometry(kind === 'planter' ? planterBody(spec) : plantBody(spec))
}
