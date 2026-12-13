// The one way a change to an existing roof reaches the document.
import { ROOF_PITCH_MAX } from '../../core/constants'
import { DEFAULT_FINISH, NATURAL, withKind } from '../../core/finishes'
import { carryParapets, roofTopOnLevel } from '../../core/parapets'
import { useHouse } from '../../core/store'
import type { RoofShape, RoofStyle } from '../../core/types'
import { useUI } from '../../core/ui'
import { closingError } from './draft'
import { asMansard } from './mansard'
import { removedDormersMessage, withFittingDormers } from './dormers'
import { roofFacesOf } from './roofEdges'

const same = (a: RoofShape, b: RoofShape) => JSON.stringify(a) === JSON.stringify(b)

/**
 * Replaces the roof `from` with `to` as one undo step. Nothing happens when they
 * are equal, or when the roof is no longer what the edit started from; a result
 * that cannot be a roof is refused with a toast.
 */
export function commitRoof(label: string, from: RoofShape, to: RoofShape): void {
  const current = useHouse.getState().doc.roofs[from.id]
  if (!current || !same(current, from) || same(from, to)) return
  const problem = closingError(to.nodes, to.style, to.bulges)
  if (problem) return useUI.getState().toast(problem)
  // v17: dormers the edit leaves without a face to stand on go in the same step (SPEC v17 rule 12).
  // R2: on the faces of the walls under it, as it is drawn (SPEC R2 rule P2).
  const { roof: fitted, removed } = withFittingDormers(to, roofFacesOf(useHouse.getState().doc, to))
  const before = roofTopOnLevel(useHouse.getState().doc, from)
  useHouse.getState().commit(label, (draft) => {
    draft.roofs[from.id] = structuredClone(fitted)
    // v20: a change of its base offset or thickness moves its parapets with its top (SPEC v20 rule 2).
    carryParapets(draft, from.id, before, from)
  })
  if (removed) useUI.getState().toast(removedDormersMessage(removed))
}

const sameFinish = (a: { kind: string; color: string }, b: { kind: string; color: string }) =>
  a.kind === b.kind && a.color === b.color

/** A shed with its high side on edge `edge` (SPEC v15 rule 13); edge 0 is left out, as a save does (absent = 0). */
export function withHighEdge(roof: RoofShape, edge: number): RoofShape {
  const rest = { ...roof }
  delete rest.highEdge
  return edge === 0 ? rest : { ...rest, highEdge: edge }
}

/**
 * The roof in another style. Finishes still at the old style's defaults take the new style's (a flat
 * roof's membrane and dark edge, a pitched roof's shingle and chalk ends), as v1–v5 drew them; chosen
 * finishes stay, except that membrane, a flat roof's own kind, becomes shingle on a pitched roof.
 */
export function restyled(roof: RoofShape, style: RoofStyle): RoofShape {
  const wasFlat = roof.style === 'flat'
  const flat = style === 'flat'
  let slopes = sameFinish(roof.slopes, DEFAULT_FINISH.slopes(wasFlat)) ? DEFAULT_FINISH.slopes(flat) : roof.slopes
  if (!flat && slopes.kind === 'membrane') slopes = withKind(slopes, 'shingle', NATURAL.roof)
  const ends = sameFinish(roof.ends, DEFAULT_FINISH.ends(wasFlat)) ? DEFAULT_FINISH.ends(flat) : roof.ends
  // A cone has one overhang, so every edge takes the largest; its one pitch is slope A's, and B follows.
  const overhangs = style === 'cone' ? roof.overhangs.map(() => Math.max(...roof.overhangs)) : roof.overhangs
  const next: RoofShape = { ...roof, style, slopes, ends, overhangs, pitchDegB: style === 'cone' ? roof.pitchDeg : roof.pitchDegB }
  if (style === 'mansard' && roof.style !== 'mansard') return asMansard(next)
  if (style !== 'mansard' && roof.style === 'mansard') return fromMansard(next)
  return next
}

/** v17: a mansard turned into another style: its break and upper pitch go, and its lower pitch comes into the usual range. */
function fromMansard(roof: RoofShape): RoofShape {
  const rest = { ...roof }
  delete rest.breakHeight
  delete rest.pitchDegUpper
  const pitchDeg = Math.min(roof.pitchDeg, ROOF_PITCH_MAX)
  return { ...rest, pitchDeg, pitchDegB: Math.min(roof.pitchDegB, ROOF_PITCH_MAX) }
}
