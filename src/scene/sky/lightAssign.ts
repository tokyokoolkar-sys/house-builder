// v21: which fixtures the New look's light pool lights (SPEC v21 L6). Pure: the pool (LightPool) feeds it the fixtures
// shown, the point the view is about and the last assignment, and puts its lights where this says.
import { levelBase, levelIndex, levelRelation } from '../../core/levels'
import { isHidden } from '../../core/lockFlags'
import type { HouseDoc, Id } from '../../core/types'
import { litCentre } from '../../features/furniture/geometry/kinds'
import { isLightKind } from '../../features/furniture/furnitureKinds'
import { fixtureIntensity } from '../../features/furniture/lights'
import { drawnHeight, furnitureLift, furniturePoint } from '../../features/furniture/furniturePose'

/** a fixture that has no light keeps losing to one that has, unless this much nearer the focus, metres */
export const LIGHT_HYSTERESIS = 1

export interface Point3 {
  x: number
  y: number
  z: number
}

export interface Fixture {
  id: Id
  /** where its light sits, in the world: inside its lit part */
  position: Point3
  levelId: Id
  /** how bright its light is, and how far it reaches (metres) */
  candela: number
  reach: number
}

/** how far a lamp's light reaches, metres */
export const LAMP_REACH = 6

/** One fixture id per pool slot, or null where the slot lights nothing. */
export type Assignment = (Id | null)[]

const distance = (a: Point3, b: Point3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

/**
 * The pool's slots, nearest fixtures first (SPEC v21 L6). A fixture that had a slot keeps it, and its slot index, unless
 * one without a slot is at least LIGHT_HYSTERESIS nearer the focus, so lights do not flick between two fixtures at
 * nearly the same distance as the view moves. Newcomers take the free slots, lowest first, nearest first.
 */
export function assignLights(fixtures: readonly Fixture[], focus: Point3, previous: readonly (Id | null)[], pool: number): Assignment {
  const away = new Map(fixtures.map((f) => [f.id, distance(f.position, focus)]))
  // Nearest first; the id settles a tie, so the same input always gives the same slots.
  const byDistance = [...away.keys()].sort((a, b) => away.get(a)! - away.get(b)! || (a < b ? -1 : a > b ? 1 : 0))
  const lit = new Set<Id>()
  for (const id of previous.slice(0, pool)) if (id !== null && away.has(id) && !lit.has(id)) lit.add(id)
  for (const id of byDistance) {
    if (lit.size >= pool) break
    lit.add(id)
  }
  // Swap the farthest lit one for the nearest unlit one while the unlit one is far enough nearer.
  for (;;) {
    const outside = byDistance.find((id) => !lit.has(id))
    const farthest = byDistance.findLast((id) => lit.has(id))
    if (outside === undefined || farthest === undefined || away.get(outside)! + LIGHT_HYSTERESIS > away.get(farthest)!) break
    lit.delete(farthest)
    lit.add(outside)
  }
  const slots: Assignment = Array.from({ length: pool }, (_, i) => {
    const id = previous[i] ?? null
    return id !== null && lit.has(id) && previous.indexOf(id) === i ? id : null
  })
  const placed = new Set(slots.filter((id): id is Id => id !== null))
  const newcomers = byDistance.filter((id) => lit.has(id) && !placed.has(id))
  for (let i = 0; i < pool && newcomers.length > 0; i++) if (slots[i] === null) slots[i] = newcomers.shift()!
  return slots
}

/**
 * The fixtures shown, with their lights' places (SPEC v21 L6): the furniture the layer draws (FurnitureMeshes: not
 * hidden, its level not above the active one; repeat copies included, as `view` is the house as shown) that is a light
 * kind. The cutaway hides walls and roofs, never furniture, so it takes nothing out here.
 */
export function shownFixtures(view: HouseDoc, activeLevelId: Id): Fixture[] {
  const out: Fixture[] = []
  for (const piece of Object.values(view.furniture)) {
    if (!isLightKind(piece.kind) || isHidden(view, 'furniture', piece) || levelIndex(view, piece.levelId) < 0) continue
    if (levelRelation(view, piece.levelId, activeLevelId) === 'above') continue
    // v26: a pendant's light sits in the drop as drawn, which a short level shortens.
    const centre = litCentre({ ...piece, height: drawnHeight(view, piece) })
    if (!centre) continue
    // The light's place in the piece's frame as drawn: a mirrored piece's x is flipped.
    const plan = furniturePoint(piece, { x: piece.mirrored ? -centre.x : centre.x, z: centre.z })
    const y = levelBase(view, piece.levelId) + furnitureLift(view, piece) + centre.y
    out.push({ id: piece.id, levelId: piece.levelId, position: { x: plan.x, y, z: plan.z }, candela: fixtureIntensity(piece.kind), reach: LAMP_REACH })
  }
  return out
}
