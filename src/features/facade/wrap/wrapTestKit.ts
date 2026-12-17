// Hand-built wraps for this folder's tests.
import { WALL_THICKNESS } from '../../../core/constants'
import { defaultPattern } from '../../../core/facadePattern'
import type { Facade, FacadePattern, HouseDoc, Side } from '../../../core/types'
import { wrapChain } from './chain'
import { atsAlong, wrapStretches } from './stretch'

export const GAP = 0.05
/** a default wall's face line, out from its centre line: half the wall and the gap */
export const D = WALL_THICKNESS / 2 + GAP
const finish = { kind: 'painted' as const, color: 'chalk' as const }

export const brick = (over: Partial<FacadePattern> = {}): FacadePattern => ({ ...defaultPattern(), fit: 'fixed', ...over })
export const patternLayer = (pattern = brick()): Facade => ({ kind: 'pattern', gap: GAP, depth: 0.1, size: 0.05, spacing: 0.15, finish, pattern })

/** Puts the wrap `id` on the chain from a face: the layer on every face, each `at` following on from `firstAt`. */
export function wrapped(doc: HouseDoc, wallId: string, side: Side, pattern = brick(), id = 'w', firstAt = 0): HouseDoc {
  const chain = wrapChain(doc, { wallId, side }, () => true)
  const ats = atsAlong(wrapStretches(doc, chain, GAP), firstAt)
  chain.faces.forEach((face, k) => {
    const layer: Facade = { ...patternLayer(structuredClone(pattern)), wrap: { id, at: ats[k], back: face.back } }
    doc.walls[face.wallId].facade = { ...doc.walls[face.wallId].facade, [face.side]: layer }
  })
  return doc
}

/** Each face's wrap, `wallId:side` → wrap. */
export const wrapsOf = (doc: HouseDoc) =>
  Object.fromEntries(
    Object.values(doc.walls).flatMap((wall) =>
      (['left', 'right'] as const).flatMap((side) => (wall.facade?.[side]?.wrap ? [[`${wall.id}:${side}`, wall.facade[side].wrap]] : [])),
    ),
  )
