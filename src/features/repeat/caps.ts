// The steps a repeat takes and the caps on its copies (SPEC v12 rules 2, 3). Pure.
import { REPEAT_COUNT_MAX, REPEAT_TOTAL_MAX } from '../../core/constants'
import { carrierOf } from '../../core/carrier'
import type { FreeShape, HouseDoc, Id, Repeat, RepeatMember, Step3 } from '../../core/types'
import { recordsOf } from '../../core/collections'

/** At most this many copies of walls, openings, floors, roofs, stairs and voids in a house: they are drawn one by one. */
export const HOUSE_COPY_MAX = 200
/** Break apart is refused above this many objects. */
export const BREAK_APART_MAX = 2000
/** A repeat's spacing, either way (SPEC v12 rule 3). */
export const SPACING_MIN = 0.05
export const SPACING_MAX = 24
/** What a new repeat's spacing is at least. */
export const SPACING_DEFAULT_MIN = 0.5

export const HOUSE_CAP_TEXT = `At most ${HOUSE_COPY_MAX} copies of walls, doors, windows, floors, roofs, stairs and voids in a house`
export const TOTAL_CAP_TEXT = `At most ${REPEAT_TOTAL_MAX.toLocaleString('en-GB')} copies in a repeat`

/** Every copy's steps (i along, j across), the members' (0, 0) left out, at most REPEAT_TOTAL_MAX in all with them. */
export function copyCells(repeat: Repeat): [number, number][] {
  const cells: [number, number][] = []
  const across = repeat.across ? Math.max(1, repeat.acrossCount ?? 1) : 1
  for (let j = 0; j < across; j++) {
    for (let i = 0; i < repeat.count; i++) {
      if (i === 0 && j === 0) continue
      if (cells.length >= REPEAT_TOTAL_MAX - 1) return cells
      cells.push([i, j])
    }
  }
  return cells
}

/** Where copy (i, j) stands from its member. */
export function cellStep(repeat: Repeat, i: number, j: number): Step3 {
  const across = repeat.across ?? { x: 0, y: 0, z: 0 }
  const tidy = (v: number) => Math.round(v * 1e6) / 1e6 + 0
  return {
    x: tidy(i * repeat.along.x + j * across.x),
    y: tidy(i * repeat.along.y + j * across.y),
    z: tidy(i * repeat.along.z + j * across.z),
  }
}

export const stepLength = (step: Step3): number => Math.hypot(step.x, step.y, step.z)

const has = (doc: HouseDoc, { kind, id }: RepeatMember) => Object.hasOwn(recordsOf(doc, kind), id)

/** How many objects drawn one by one each copy of the repeat makes: walls with their openings, floors, roofs, stairs, voids, openings. */
export function viewPerCell(doc: HouseDoc, repeat: Repeat): number {
  let n = 0
  for (const member of repeat.members) {
    if (!has(doc, member) || member.kind === 'column' || member.kind === 'shape') continue
    n += 1
    if (member.kind === 'wall') for (const o of Object.values(doc.openings)) if (o.wallId === member.id) n += 1
  }
  return n
}

/** How many objects drawn one by one every copy (not the members) makes, together; one repeat left out when asked. */
export function houseCopies(doc: HouseDoc, except?: Id): number {
  let n = 0
  for (const repeat of Object.values(doc.repeats)) {
    if (repeat.id !== except) n += copyCells(repeat).length * viewPerCell(doc, repeat)
  }
  return n
}

/** The solid shapes a member carries: those on a wall, v50: a floor or a roof. A cut is not repeated (SPEC v12 rule 13). */
export function carriedSolids(doc: HouseDoc, { kind, id }: RepeatMember): FreeShape[] {
  if (kind !== 'wall' && kind !== 'floor' && kind !== 'roof') return []
  return Object.values(doc.shapes).filter((shape) => {
    const on = shape.mode === 'solid' ? carrierOf(shape) : null
    return on?.kind === kind && on.id === id
  })
}

/** Every object (stored and instanced) the copies would become, for Break apart. */
export function objectsPerCell(doc: HouseDoc, repeat: Repeat): number {
  let n = 0
  for (const member of repeat.members) {
    if (!has(doc, member)) continue
    n += 1
    if (member.kind === 'wall') for (const o of Object.values(doc.openings)) if (o.wallId === member.id) n += 1
    n += carriedSolids(doc, member).length
  }
  return n
}

/**
 * The most a count can be (`which`: along or across), with the other as it is: 1,000 each way, 5,000 copies in
 * all, and the house's 200 copies drawn one by one. With the reason it stops there.
 */
export function countLimit(doc: HouseDoc, repeat: Repeat, which: 'count' | 'acrossCount'): { max: number; why: string } {
  const other = which === 'count' ? (repeat.across ? (repeat.acrossCount ?? 1) : 1) : repeat.count
  let max = REPEAT_COUNT_MAX
  let why = `At most ${REPEAT_COUNT_MAX.toLocaleString('en-GB')} each way`
  const total = Math.floor(REPEAT_TOTAL_MAX / other)
  if (total < max) [max, why] = [total, TOTAL_CAP_TEXT]
  const per = viewPerCell(doc, repeat)
  if (per > 0) {
    const room = Math.max(0, HOUSE_COPY_MAX - houseCopies(doc, repeat.id))
    const fits = Math.floor((Math.floor(room / per) + 1) / other)
    if (fits < max) [max, why] = [fits, HOUSE_CAP_TEXT]
  }
  return { max: Math.max(1, max), why }
}

