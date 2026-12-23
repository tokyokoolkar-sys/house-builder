// v52: which shapes a plant of the house may be grown in, and what it is grown from (SPEC v52 rules 2, 7, 8). No three.js,
// as the save and the group's paste read it.
import { mixSeed, textSeed } from '../../core/random'
import type { Furniture, FurnitureKind, HouseDoc, PlantShape } from '../../core/types'
import type { PlantForm } from '../plants/grow'
import { NATURAL_SIZES } from '../plants/naturalSizes'

const TREES: readonly PlantShape[] = ['broad', 'spreading', 'column', 'stems', 'conifer', 'palm']
const SHRUBS: readonly PlantShape[] = ['loose', 'flowering', 'clipped', 'grass']

/** The shapes each kind of plant may have, as its card lists them; a hedge has only its own. */
const SHAPES: Partial<Record<FurnitureKind, readonly PlantShape[]>> = { tree: TREES, 'small-tree': TREES, shrub: SHRUBS, planter: SHRUBS }
export const plantShapes = (kind: string): readonly PlantShape[] => (Object.hasOwn(SHAPES, kind) ? SHAPES[kind as FurnitureKind]! : [])

export const SHAPE_LABELS: Record<PlantShape, string> = {
  broad: 'Broad',
  spreading: 'Spreading',
  column: 'Column',
  stems: 'Many stems',
  conifer: 'Conifer',
  palm: 'Palm',
  loose: 'Loose',
  flowering: 'Flowering',
  clipped: 'Clipped',
  grass: 'Grass',
}

/** The shape a plant of this kind has when it says nothing. */
export const firstShape = (kind: string): PlantShape => (kind === 'tree' ? 'broad' : kind === 'small-tree' ? 'stems' : 'loose')

type Plant = Pick<Furniture, 'kind'> & Partial<Pick<Furniture, 'id' | 'shape' | 'seed'>>

/** What a plant of the house is grown as. */
export function plantForm({ kind, shape }: Plant): PlantForm {
  if (kind === 'hedge') return 'hedge'
  return shape && plantShapes(kind).includes(shape) ? shape : firstShape(kind)
}

/** What it is grown from: its own seed, else its id, so a plant placed or copied has a shape of its own. */
export const plantSeed = ({ id, seed }: Plant): number => seed ?? textSeed(id ?? '')

/** A repeat's copies take turns through this many shapes, the first of them the repeated plant's own (rule 7). */
const REPEAT_SHAPES = 8
export function repeatedSeed(plant: Plant, i: number, j: number): number {
  const turn = (i + 3 * j) % REPEAT_SHAPES
  return turn === 0 ? plantSeed(plant) : mixSeed(plantSeed(plant), turn)
}

/** How many plants of the house are grown from this one's seed, itself with them: a row broken apart has like ones. */
export function plantsLike(doc: HouseDoc, plant: Plant): number {
  const seed = plantSeed(plant)
  return Object.values(doc.furniture).filter((other) => plantSeed(other) === seed).length
}

/**
 * The seed a plant pasted as a new piece keeps: its own when fewer plants of the house have it than when it was taken
 * (`had`: one cut and pasted, or brought from another house, stays the plant it was), else none, so that its new id
 * gives it a shape of its own.
 */
export const pastedSeed = (doc: HouseDoc, plant: Plant, had = 1): number | undefined => (plantsLike(doc, plant) < had ? plantSeed(plant) : undefined)

/** How wide a plant of this shape is for its height. */
export const naturalWidth = (shape: PlantShape, height: number): number => (NATURAL_SIZES[shape][0] / NATURAL_SIZES[shape][1]) * height
