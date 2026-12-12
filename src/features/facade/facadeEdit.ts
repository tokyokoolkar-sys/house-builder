// The facade layer's card edits (SPEC v16 rule 12): one undo step per change, on one side of one wall.
import { FACADE } from '../../core/constants'
import { DEFAULT_FINISH } from '../../core/finishes'
import { facadeLimits } from '../../core/openingShape'
import { useHouse } from '../../core/store'
import type { Facade, FacadeKind, Id, Side, Wall } from '../../core/types'

/** The numbers a card types, and the undo label each change is committed under. */
export type FacadeNumber = 'gap' | 'depth' | 'size' | 'spacing'
export const FACADE_NUMBER_LABELS: Record<FacadeNumber, string> = { gap: 'Facade gap', depth: 'Facade depth', size: 'Facade size', spacing: 'Facade spacing' }

/** A step of the − / + buttons, metres. */
export const FACADE_STEP = 0.01

const LOUVRES: readonly FacadeKind[] = ['louvreV', 'louvreH']
export const isLouvre = (kind: FacadeKind): boolean => LOUVRES.includes(kind)

/** A new layer of this kind: the defaults of FACADE and the finish of a default opening frame (classic). */
export function newFacade(kind: FacadeKind): Facade {
  return {
    kind,
    gap: FACADE.gap.default,
    depth: FACADE.depth.default,
    size: FACADE.size.default,
    spacing: FACADE.spacing.default,
    finish: DEFAULT_FINISH.frame('classic'),
  }
}

const roundMillimetre = (metres: number) => Math.round(metres * 1000) / 1000

/** Picks a kind for a side's layer; null takes the layer away. The layer's numbers and finish stay when only its kind changes. */
export function setFacadeKind(wallId: Id, side: Side, kind: FacadeKind | null): boolean {
  const { doc, commit } = useHouse.getState()
  const wall = doc.walls[wallId]
  if (!wall) return false
  const current = wall.facade?.[side]
  if (kind === null ? !current : current?.kind === kind) return false
  commit('Facade', (draft) => {
    const target = draft.walls[wallId]
    if (kind === null) {
      delete target.facade?.[side]
      if (target.facade && !Object.keys(target.facade).length) delete target.facade
      return
    }
    target.facade = { ...target.facade, [side]: facadeLimits(current ? { ...current, kind } : newFacade(kind)) }
  })
  return true
}

/** Sets one of a layer's numbers, pulled into its limits. No commit when it is already so. */
export function setFacadeNumber(wallId: Id, side: Side, key: FacadeNumber, value: number): boolean {
  const current = useHouse.getState().doc.walls[wallId]?.facade?.[side]
  if (!current || !Number.isFinite(value)) return false
  const next = facadeLimits({ ...current, [key]: roundMillimetre(value) })
  if (next[key] === current[key] && next.size === current.size) return false
  useHouse.getState().commit(FACADE_NUMBER_LABELS[key], (draft) => {
    const target = draft.walls[wallId]
    if (target?.facade?.[side]) target.facade[side] = next
  })
  return true
}

/** One step of a number, held within its limits. */
export function stepFacade(wallId: Id, side: Side, key: FacadeNumber, direction: 1 | -1): boolean {
  const current = useHouse.getState().doc.walls[wallId]?.facade?.[side]
  return current ? setFacadeNumber(wallId, side, key, current[key] + direction * FACADE_STEP) : false
}

/** Turns "over openings" on or off for a louvred layer. No commit when it is already so, or the kind is not louvres. */
export function setFacadeOverOpenings(wallId: Id, side: Side, on: boolean): boolean {
  const current = useHouse.getState().doc.walls[wallId]?.facade?.[side]
  if (!current || !isLouvre(current.kind) || (current.overOpenings === true) === on) return false
  useHouse.getState().commit('Facade over openings', (draft) => {
    const target = draft.walls[wallId]?.facade?.[side]
    if (target && on) target.overOpenings = true
    else if (target) delete target.overOpenings
  })
  return true
}

/** The layer on one side of a wall, if it has one. */
export const facadeOf = (wall: Wall | undefined, side: Side): Facade | undefined => wall?.facade?.[side]
