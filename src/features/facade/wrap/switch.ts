// v38 (SPEC v38 rules 15, 21 and 22): the "Wrap round corners" switch of a wall face's pattern card. Each turn of it is
// one commit, so one undo step; the store's settleWraps then keeps the wrap whole.
import { facadeLimits } from '../../../core/openingShape'
import { useHouse } from '../../../core/store'
import type { Facade, HouseDoc, Id, Side } from '../../../core/types'
import { faceBeyond, faceKey, wrapChain, type WrapChain, type WrapFace } from './chain'
import { unwrappedLayer } from './settle'
import { atsAlong, wrapStretches } from './stretch'

const layerOf = (doc: HouseDoc, face: { wallId: Id; side: Side }): Facade | undefined => doc.walls[face.wallId]?.facade?.[face.side]

/** What turning the switch on writes: each face's place in the wrap, the wrap's id (null for a new one) and its layer. */
export interface WrapPlan {
  faces: { face: WrapFace; at: number }[]
  id: string | null
  layer: Facade
}

/** The chain run the other way: each face walked back. */
const reversed = (faces: readonly WrapFace[]): WrapFace[] => faces.map((face) => ({ ...face, back: !face.back })).reverse()

/**
 * What the switch turned on at a face would do (rule 15), or null when it cannot: the face holds no pattern, is in a
 * wrap already, or meets no face it could wrap on to. The chain is walked in the face's own direction (rule 22) over
 * faces in no wrap. Where an end of it meets a wrap (the one behind first), the chain joins that wrap: its layer, its
 * id, and `at`s following on from the face it meets. Otherwise a new wrap of this face's layer, the face at 0, so no
 * copy of it moves.
 */
export function wrapPlan(doc: HouseDoc, wallId: Id, side: Side): WrapPlan | null {
  const own = layerOf(doc, { wallId, side })
  if (own?.kind !== 'pattern' || !own.pattern || own.wrap) return null
  const chain = wrapChain(doc, { wallId, side }, (face) => !layerOf(doc, face)?.wrap)
  if (!chain.faces.length) return null
  const meets = chain.closed
    ? []
    : [
        { face: faceBeyond(doc, chain.faces[0], false), behind: true },
        { face: faceBeyond(doc, chain.faces[chain.faces.length - 1], true), behind: false },
      ]
  for (const { face, behind } of meets) {
    const layer = face && layerOf(doc, face)
    if (!face || !layer?.wrap || layer.kind !== 'pattern' || !layer.pattern) continue
    const { wrap } = layer
    // The run as the wrap goes: its way round where the face met is the stored one.
    const walked = behind ? [face, ...chain.faces] : [...chain.faces, face]
    const faces = face.back === wrap.back ? walked : reversed(walked)
    const run: WrapChain = { faces, closed: false }
    const along = atsAlong(wrapStretches(doc, run, facadeLimits(layer).gap), 0)
    const met = faces.findIndex((f) => faceKey(f) === faceKey(face))
    const shift = wrap.at - along[met]
    const rest = { ...layer }
    delete rest.wrap
    return { faces: faces.flatMap((f, k) => (k === met ? [] : [{ face: f, at: along[k] + shift }])), id: wrap.id, layer: rest }
  }
  if (chain.faces.length < 2) return null
  const along = atsAlong(wrapStretches(doc, chain, facadeLimits(own).gap), 0)
  const at = along[chain.faces.findIndex((f) => f.wallId === wallId && f.side === side)]
  return { faces: chain.faces.map((face, k) => ({ face, at: along[k] - at })), id: null, layer: own }
}

/** Turns the switch on at a face (rule 15): one undo step "Wrap round corners". False, and no commit, when it cannot. */
export function wrapFace(wallId: Id, side: Side): boolean {
  const { doc, commit } = useHouse.getState()
  const plan = wrapPlan(doc, wallId, side)
  if (!plan) return false
  const id = plan.id ?? crypto.randomUUID()
  commit('Wrap round corners', (draft) => {
    for (const { face, at } of plan.faces) {
      const wall = draft.walls[face.wallId]
      wall.facade = { ...wall.facade, [face.side]: { ...structuredClone(plan.layer), wrap: { id, at, back: face.back } } }
    }
  })
  return true
}

/**
 * Turns the switch off at a face (rule 15): every face of its wrap keeps the pattern, measured from its own start
 * (rule 21). One undo step "Unwrap corners"; false, and no commit, when the face is in no wrap.
 */
export function unwrapFace(wallId: Id, side: Side): boolean {
  const { doc, commit } = useHouse.getState()
  const id = layerOf(doc, { wallId, side })?.wrap?.id
  if (id === undefined) return false
  commit('Unwrap corners', (draft) => {
    for (const wall of Object.values(draft.walls)) {
      for (const s of ['left', 'right'] as const) {
        if (wall.facade?.[s]?.wrap?.id !== id) continue
        wall.facade = { ...wall.facade, [s]: unwrappedLayer(draft, wall.id, s) }
      }
    }
  })
  return true
}
