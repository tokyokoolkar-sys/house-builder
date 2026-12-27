// The copies a house's repeats make (SPEC v12 rule 2). Copies of walls (with their openings), openings, floors,
// roofs, stairs and voids join the house as shown under virtual ids; column and solid shape copies are drawn
// instanced (RepeatCopies), so they are worked out here but left out of the view.
import { arcLength } from '../walls/arc'
import { carriedSolids, cellStep, copyCells, HOUSE_COPY_MAX, stepLength } from './caps'
import type { Column, FreeShape, Furniture, HouseDoc, Id, Opening, Railing, Repeat, Step3, Vec2, Wall } from '../../core/types'
import { virtualId } from '../../core/virtual'
import { PLATFORM_HEIGHT_MAX } from '../../core/constants'
import { bottomOf, levelBase, levelHeight, wallTop } from '../../core/levels'
import { hangsFromCeiling, isPlantKind } from '../furniture/furnitureKinds'
import { repeatedSeed } from '../furniture/plantShapes'
import { putBase } from '../../core/standing'
import { keepShown } from '../../core/untouched'
import { holesOf } from '../openings/runs'

/** float noise in a sum of heights */
const SLACK = 1e-6
const tidy = (v: number) => Math.round(v * 1e6) / 1e6 + 0

/** v26: the level whose floor stands at `height` metres above the ground, or null when no level's floor is there. */
function levelWithBase(doc: HouseDoc, height: number): Id | null {
  return doc.levels.find((level) => Math.abs(levelBase(doc, level.id) - height) < SLACK)?.id ?? null
}

/**
 * v13 (SPEC rule 14): where a wall's copy `rise` metres up stands, or null when it may not: past 1.2 m above its
 * floor, at or over its top, or with a door or window of it no longer under its top.
 */
export function raisedWallBase(doc: HouseDoc, wall: Wall, openings: readonly Opening[], rise: number): number | null {
  const base = tidy(bottomOf(wall) + rise)
  if (base < -SLACK || base > PLATFORM_HEIGHT_MAX + SLACK) return null
  const room = wallTop(doc, wall) - base
  if (room <= SLACK || openings.some((o) => o.sill + o.height > room + SLACK)) return null
  return base
}

/** The same for a column: past 1.2 m, or with its top past its level's wall top (the level above). */
export function raisedColumnBase(doc: HouseDoc, column: Column, rise: number): number | null {
  const base = tidy(bottomOf(column) + rise)
  if (base < -SLACK || base > PLATFORM_HEIGHT_MAX + SLACK) return null
  return base + column.height > levelHeight(doc, column.levelId) + SLACK ? null : base
}

/** How many copies of each repeat's lone doors and windows did not fit on their wall, by the view they were left out of. */
const misses = new WeakMap<HouseDoc, Record<Id, number>>()

const moved = (p: Vec2, step: Step3): Vec2 => ({ x: Math.round((p.x + step.x) * 1e6) / 1e6 + 0, z: Math.round((p.z + step.z) * 1e6) / 1e6 + 0 })

/** Whether two spans of a wall share more than a hair. */
const overlaps = (a: Opening, b: Opening) => Math.abs(a.offset - b.offset) < (a.width + b.width) / 2 - 1e-6

/**
 * Copy k of a lone door or window, k steps along its wall: null when it would leave the wall or overlap another
 * opening on it (the stored ones and the copies already placed).
 */
function steppedOpening(doc: HouseDoc, view: HouseDoc, opening: Opening, along: number, id: Id): Opening | null {
  const wall = view.walls[opening.wallId]
  if (!wall) return null
  const offset = Math.round((opening.offset + along) * 1e6) / 1e6
  const half = opening.width / 2
  if (offset - half < -1e-6 || offset + half > arcLength(wall) + 1e-6) return null
  const copy: Opening = { ...structuredClone(opening), id, offset }
  for (const other of Object.values(view.openings)) if (other.wallId === wall.id && overlaps(other, copy)) return null
  // v44 (SPEC v44 F2): and the part of a stored window anchored on a wall it runs on from, as this wall cuts it.
  for (const hole of holesOf(doc, wall.id)) if (doc.openings[hole.id]?.wallId !== wall.id && overlaps(hole, copy)) return null
  return copy
}

/** The house with every repeat's copies added as ordinary objects under virtual ids (core/view). */
export function expandRepeats(doc: HouseDoc): HouseDoc {
  const repeats = Object.values(doc.repeats)
  if (repeats.length === 0) return doc
  const view: HouseDoc = {
    ...doc,
    walls: { ...doc.walls },
    openings: { ...doc.openings },
    floors: { ...doc.floors },
    roofs: { ...doc.roofs },
    stairs: { ...doc.stairs },
    voids: { ...doc.voids },
    railings: { ...doc.railings },
    furniture: { ...doc.furniture },
  }
  const missed: Record<Id, number> = {}
  // The house's copies drawn one by one; the card stops at the cap, this only keeps an odd file from drawing more.
  let budget = HOUSE_COPY_MAX
  for (const repeat of repeats) {
    missed[repeat.id] = 0
    const spacing = [stepLength(repeat.along), repeat.across ? stepLength(repeat.across) : 0]
    // A member wall's openings, found once.
    const carried = new Map<Id, Opening[]>()
    for (const member of repeat.members) {
      if (member.kind === 'wall') carried.set(member.id, Object.values(doc.openings).filter((o) => o.wallId === member.id))
    }
    for (const [i, j] of copyCells(repeat)) {
      const step = cellStep(repeat, i, j)
      const copyId = (id: Id) => virtualId(repeat.id, i, j, id)
      for (const { kind, id } of repeat.members) {
        if (budget <= 0) break
        switch (kind) {
          case 'wall': {
            const wall = doc.walls[id]
            if (!wall) break
            const wallId = copyId(id)
            const copy: Wall = { ...structuredClone(wall), id: wallId, a: moved(wall.a, step), b: moved(wall.b, step) }
            // v38 (SPEC v38 rule 17): each cell's copies of a wrap's faces are a wrap of their own, laid out as the original.
            for (const layer of Object.values(copy.facade ?? {})) {
              if (layer.wrap) layer.wrap = { ...layer.wrap, id: copyId(layer.wrap.id) }
            }
            if (step.y !== 0) {
              // Up (v13): the copy stands higher, or is left out like a door that does not fit.
              const base = raisedWallBase(doc, wall, carried.get(id) ?? [], step.y)
              if (base === null) {
                missed[repeat.id] += 1
                break
              }
              putBase(copy, base)
            }
            view.walls[wallId] = copy
            budget -= 1
            for (const o of carried.get(id) ?? []) {
              view.openings[copyId(o.id)] = { ...structuredClone(o), id: copyId(o.id), wallId }
              budget -= 1
            }
            break
          }
          case 'opening': {
            const opening = doc.openings[id]
            if (!opening) break
            const copy = steppedOpening(doc, view, opening, i * spacing[0] + j * spacing[1], copyId(id))
            if (copy) {
              view.openings[copy.id] = copy
              budget -= 1
            } else missed[repeat.id] += 1
            break
          }
          case 'floor':
          case 'void': {
            const shape = doc[`${kind}s`][id]
            if (!shape) break
            const copy = { ...structuredClone(shape), id: copyId(id), nodes: shape.nodes.map((p) => moved(p, step)) }
            ;(view[`${kind}s`] as Record<Id, typeof copy>)[copy.id] = copy
            budget -= 1
            break
          }
          // v15: a railing copy stands its step up from the member's base, and is drawn and walked like any copy.
          case 'railing': {
            const railing = doc.railings[id]
            if (!railing) break
            const copy: Railing = { ...structuredClone(railing), id: copyId(id), nodes: railing.nodes.map((p) => moved(p, step)) }
            putBase(copy, (railing.base ?? 0) + step.y)
            view.railings[copy.id] = copy
            budget -= 1
            break
          }
          // v18: a piece's copy stands its step up from the member's own base, as a railing's does.
          case 'furniture': {
            const piece = doc.furniture[id]
            if (!piece) break
            const copy: Furniture = { ...structuredClone(piece), id: copyId(id), at: moved(piece.at, step) }
            putBase(copy, (piece.base ?? 0) + step.y)
            // v52: a row of plants is not one plant over and over (SPEC v52 rule 7).
            if (isPlantKind(piece.kind)) copy.seed = repeatedSeed(piece, i, j)
            // v26: a ceiling fixture hangs from the ceiling of the level it stands on, so a copy stepped onto another
            // level's floor is that level's, and hangs from its ceiling (its base is not used by a ceiling fixture).
            const onto = hangsFromCeiling(piece.kind) ? levelWithBase(doc, levelBase(doc, piece.levelId) + step.y) : null
            if (onto) {
              copy.levelId = onto
              delete copy.base
            }
            view.furniture[copy.id] = copy
            budget -= 1
            break
          }
          case 'roof': {
            const roof = doc.roofs[id]
            if (!roof) break
            // v17: a copy's dormers move with it, and get ids of their own (as its other objects do).
            const dormers = roof.dormers?.map((d) => ({ ...structuredClone(d), id: copyId(d.id), at: moved(d.at, step) }))
            view.roofs[copyId(id)] = { ...structuredClone(roof), id: copyId(id), nodes: roof.nodes.map((p) => moved(p, step)), ...(dormers ? { dormers } : {}) }
            budget -= 1
            break
          }
          case 'stair': {
            const stair = doc.stairs[id]
            if (!stair) break
            view.stairs[copyId(id)] = { ...structuredClone(stair), id: copyId(id), at: moved(stair.at, step) }
            budget -= 1
            break
          }
          // Columns and shapes are drawn instanced (instancedCopies); a column copy that cannot go up is counted here.
          case 'column': {
            const column = doc.columns[id]
            if (column && step.y !== 0 && raisedColumnBase(doc, column, step.y) === null) missed[repeat.id] += 1
            break
          }
          case 'shape':
            break
        }
      }
    }
  }
  misses.set(view, missed)
  return view
}

/**
 * v55: the same, with the lists and the copies of the house shown before that say the same, when only stairs or railings changed
 * since (core/untouched.ts). The copies are compared too: a stair more can leave out a wall's copy, where they stop at their cap.
 */
export function expandAfter(last: { doc: HouseDoc; view: HouseDoc } | null, doc: HouseDoc): HouseDoc {
  const view = expandRepeats(doc)
  const kept = last && view !== doc ? keepShown(last, { doc, view }) : view
  misses.set(kept, misses.get(view) ?? {})
  return kept
}

/** How many copies of a repeat's lone doors and windows did not fit on their wall (v13: and of its walls and columns that could not go up), in a view expandRepeats made. */
export const missedCopies = (view: HouseDoc, repeatId: Id): number => misses.get(view)?.[repeatId] ?? 0

/** A repeat's column and solid shape copies: the members drawn instanced, and where each copy stands from its member. */
export interface InstancedCopies {
  steps: Step3[]
  /** each step's (i, j), for the copies' ids */
  cells: [number, number][]
  columns: Column[]
  /** v13: each column's own copies, the ones that cannot go up left out (SPEC rule 14); one per column, in its order */
  columnCopies: { steps: Step3[]; cells: [number, number][] }[]
  /** solid shapes: members, and those the members carry */
  shapes: FreeShape[]
}

export function instancedCopies(doc: HouseDoc, repeat: Repeat): InstancedCopies {
  const columns: Column[] = []
  const shapes: FreeShape[] = []
  for (const member of repeat.members) {
    const { kind, id } = member
    if (kind === 'column' && doc.columns[id]) columns.push(doc.columns[id])
    // A cut is not repeated (SPEC v12 rule 13); Repeat refuses one, but a file may hold it.
    if (kind === 'shape' && doc.shapes[id]?.mode === 'solid') shapes.push(doc.shapes[id])
  }
  shapes.push(...repeat.members.flatMap((member) => carriedSolids(doc, member)))
  const cells = columns.length || shapes.length ? copyCells(repeat) : []
  const steps = cells.map(([i, j]) => cellStep(repeat, i, j))
  const columnCopies = columns.map((column) => {
    const kept = steps.flatMap((step, k) => (step.y === 0 || raisedColumnBase(doc, column, step.y) !== null ? [k] : []))
    return { steps: kept.map((k) => steps[k]), cells: kept.map((k) => cells[k]) }
  })
  return { steps, cells, columns, columnCopies, shapes }
}
