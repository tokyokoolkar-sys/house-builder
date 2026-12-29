// v52: a plant's drawn body (SPEC v52), in the piece's frame as every kind's (see massing.ts): bottom at y = 0, centred
// on x and z, inside the w × d × h box. It is grown (features/plants) from its shape and its seed.
import type { BufferGeometry } from 'three'
import type { Furniture } from '../../../core/types'
import { GARDEN_WEIGHT, plantGeometry } from '../../plants/plantGeometry'
import { grownBody, type PlantOrder } from '../../plants/plantParts'
import { plantForm, plantSeed } from '../plantShapes'

export type PlantInput = Pick<Furniture, 'kind' | 'width' | 'depth' | 'height'> & Partial<Pick<Furniture, 'id' | 'shape' | 'seed'>>

/** What is grown for a plant of the house. */
export function plantOrder(piece: PlantInput): PlantOrder {
  const { kind, width, depth, height } = piece
  return { planter: kind === 'planter', spec: { form: plantForm(piece), seed: plantSeed(piece), width, depth, height, weight: GARDEN_WEIGHT } }
}

/** The drawn body of a plant of the house. */
export const buildPlantGeometry = (piece: PlantInput): BufferGeometry => plantGeometry(grownBody(plantOrder(piece)))
