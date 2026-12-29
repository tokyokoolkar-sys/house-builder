// Joins (SPEC v16 rules 16–18): several solid free shapes on one level that draw as one union. Pure: no store, no
// three.js. A join is a shared `join` id on each member, and its identity is the pair (level, id): the same id on two
// levels is two joins (the save gives the upper level's copy a fresh id, so it never meets the lower one again).
import { carrierOf } from '../../../core/carrier'
import type { FreeShape, HouseDoc, Id, Selection } from '../../../core/types'

export const CUT_NOT_JOINABLE = "Cut shapes can't be joined"
export const WALL_NOT_JOINABLE = "Shapes on a wall can't be joined"
export const FLOOR_NOT_JOINABLE = "Shapes on a floor or roof can't be joined"
export const REPEAT_NOT_JOINABLE = "A repeat's shapes can't be joined"
export const LEVELS_NOT_JOINABLE = 'Join shapes on one storey'

/** A join's identity: its level and its id, as one string (the key the unions, failures and helpers share). */
export const joinKey = (levelId: Id, join: Id): string => JSON.stringify([levelId, join])

/** The key of the join a shape is in; undefined for a shape that is in none. */
export const keyOf = (shape: Pick<FreeShape, 'levelId' | 'join'>): string | undefined => (shape.join === undefined ? undefined : joinKey(shape.levelId, shape.join))

/** The shapes a selection names, in its order; null when it names anything but shapes, or nothing. */
export function shapesSelected(doc: HouseDoc, selections: readonly Selection[]): FreeShape[] | null {
  if (selections.length === 0) return null
  const shapes: FreeShape[] = []
  for (const one of selections) {
    if (one.kind !== 'shape' || !Object.hasOwn(doc.shapes, one.id)) return null
    shapes.push(doc.shapes[one.id])
  }
  return shapes
}

/** The ids of every shape a repeat holds as a member (a wall's shapes ride with the wall, so they are not listed here). */
function repeatedShapes(doc: HouseDoc): Set<Id> {
  const ids = new Set<Id>()
  for (const repeat of Object.values(doc.repeats)) for (const member of repeat.members) if (member.kind === 'shape') ids.add(member.id)
  return ids
}

/**
 * Why these shapes cannot be joined, in the words the button's title gives; null when they can (SPEC v16 rule 16).
 * Two or more solid free shapes on one level, none in a repeat.
 */
export function joinBlock(doc: HouseDoc, shapes: readonly FreeShape[]): string | null {
  if (shapes.length < 2) return 'Select two or more shapes'
  if (shapes.some((shape) => shape.mode === 'cut')) return CUT_NOT_JOINABLE
  if (shapes.some((shape) => shape.attach)) return WALL_NOT_JOINABLE
  if (shapes.some((shape) => shape.host)) return FLOOR_NOT_JOINABLE
  const repeated = repeatedShapes(doc)
  if (shapes.some((shape) => repeated.has(shape.id))) return REPEAT_NOT_JOINABLE
  if (shapes.some((shape) => shape.levelId !== shapes[0].levelId)) return LEVELS_NOT_JOINABLE
  return null
}

/** The selections with every member of the joins they name added after them (SPEC v16 rule 17): one join, all of it. */
export function expandJoins(doc: HouseDoc, selections: readonly Selection[]): Selection[] {
  const joins = new Set<string>()
  for (const one of selections) {
    const key = one.kind === 'shape' && doc.shapes[one.id] ? keyOf(doc.shapes[one.id]) : undefined
    if (key !== undefined) joins.add(key)
  }
  if (joins.size === 0) return [...selections]
  const out = [...selections]
  const seen = new Set(selections.map((one) => (one.kind === 'shape' ? one.id : null)))
  for (const shape of Object.values(doc.shapes)) {
    const key = keyOf(shape)
    if (key === undefined || !joins.has(key) || seen.has(shape.id)) continue
    seen.add(shape.id)
    out.push({ kind: 'shape', id: shape.id })
  }
  return out
}

/** The members of one join (by its key), in the doc's order. */
export function membersOf(doc: HouseDoc, key: string): FreeShape[] {
  return Object.values(doc.shapes).filter((shape) => keyOf(shape) === key)
}

/** The key of the join a selection of exactly one join's members names (for "Break apart"); null for any other selection. */
export function breakableJoin(doc: HouseDoc, selections: readonly Selection[]): string | null {
  const shapes = shapesSelected(doc, selections)
  const key = shapes?.[0] && keyOf(shapes[0])
  if (!shapes || key === undefined) return null
  if (shapes.some((shape) => keyOf(shape) !== key)) return null
  const members = membersOf(doc, key)
  const picked = new Set(shapes.map((shape) => shape.id))
  return members.length === picked.size && members.every((member) => picked.has(member.id)) ? key : null
}

/**
 * Drops a join that no longer makes a union: a cut has none, and a join needs two solid members on one level
 * (the save's rule, SPEC v16 phase A). Changes `doc` in place, in the same commit as the change that asks.
 */
export function settleJoins(doc: HouseDoc): void {
  const solids = new Map<string, number>()
  for (const shape of Object.values(doc.shapes)) {
    const key = keyOf(shape)
    if (key !== undefined && shape.mode === 'solid') solids.set(key, (solids.get(key) ?? 0) + 1)
  }
  for (const shape of Object.values(doc.shapes)) {
    const key = keyOf(shape)
    if (key === undefined) continue
    if (shape.mode === 'cut' || (solids.get(key) ?? 0) < 2) delete shape.join
  }
}

/**
 * The solid members of every join that makes a union (two or more), by join key. A joined shape that is on a wall,
 * a floor or a roof, or is a cut, is not one; the join is left out.
 */
export function unionGroups(shapes: Readonly<Record<Id, FreeShape>>): Map<string, FreeShape[]> {
  const groups = new Map<string, FreeShape[]>()
  for (const shape of Object.values(shapes)) {
    const key = keyOf(shape)
    if (key === undefined || shape.mode !== 'solid' || carrierOf(shape)) continue
    groups.set(key, [...(groups.get(key) ?? []), shape])
  }
  for (const [key, members] of groups) if (members.length < 2) groups.delete(key)
  return groups
}
