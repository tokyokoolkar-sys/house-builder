// v15 track R: the one-commit changes a railing takes, from its tool, its card and its button. Plain functions, so the
// components beside them export components only.
import { editEach, given, type Given, type Ids } from '../../core/editEach'
import { useHouse } from '../../core/store'
import type { Glass, HouseDoc, Id, Railing, RailingKind, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { currentLevel } from '../../core/levels'
import { clearPoints } from './railingDraft'
import { heldRailingHeight, isFence, railingMax } from './railingKinds'
import { kindOfLook, withLook, type RailingLook } from './railingLook'
import { FIRST_RAILING, rememberRailing, useRailingSettings, type RailingSettings } from './railingSettings'
import { railingBaseAt, railingOf, freeEdgeRailings } from './railingPlace'
import { glassOfItem, sameGlass } from '../glass/glassModel'
import { hasScreenLength } from './screen/screenFace'
import type { RailingAlong } from '../../core/types'
import { alongEdge } from './railingFollow'
import { sameEdge, type EdgeCandidate } from './railingEdges'
import { followerOfSelection } from '../follow/group'

/** A railing with this look and height; null for a screen too short to stand (v36 E2 review). */
export function newRailing(id: Id, { levelId, base }: Pick<EdgeCandidate, 'levelId' | 'base'>, nodes: Vec2[], { look, height }: RailingSettings): Railing | null {
  const railing = withLook(railingOf(id, levelId, nodes, 'bars', base), look)
  if (railing.kind === 'screen' && !hasScreenLength(nodes)) return null
  return { ...railing, height: heldRailingHeight(height, railing.kind) }
}

/** Where one drawn from this point stands: on the active level, at the highest surface under it. */
export function standsAt(doc: HouseDoc, first: Vec2): { levelId: Id; base: number } {
  const levelId = currentLevel().id
  return { levelId, base: railingBaseAt(doc, levelId, first) }
}

/** Whether an edge has its railing already. */
export const edgeTaken = (doc: HouseDoc, along: RailingAlong): boolean => Object.values(doc.railings).some((r) => r.along && sameEdge(r.along, along))

/**
 * Writes the railing through the points: a railing needs two, and (v36 E2 review) a screen a length between them.
 * Returns whether it was written; when not, the points stay to go on with. v55: one begun on an edge stands where that edge
 * does (`on`), any other on what is under its first point.
 */
export function finishRailing(points: readonly Vec2[], on?: { levelId: Id; base: number }): boolean {
  if (points.length < 2) return false
  const { doc, commit } = useHouse.getState()
  const railing = newRailing(crypto.randomUUID(), on ?? standsAt(doc, points[0]), [...points], useRailingSettings.getState())
  if (!railing) return false
  commit('Railing', (draft) => void (draft.railings[railing.id] = railing))
  clearPoints()
  return true
}

export const EDGE_TAKEN = 'This edge already has a railing'

/**
 * v42 (SPEC v42 R6): a click on an edge: a railing of the tool's look and height along the whole edge, linked to it, in one
 * commit. None, with a toast, where a railing is already linked to that edge; none for a screen too short to stand.
 */
export function addEdgeRailing(along: RailingAlong): boolean {
  const { doc, commit } = useHouse.getState()
  const target = alongEdge(doc, along)
  if (!target) return false
  if (edgeTaken(doc, along)) {
    useUI.getState().toast(EDGE_TAKEN)
    return false
  }
  const railing = newRailing(crypto.randomUUID(), target, target.nodes, useRailingSettings.getState())
  if (!railing) return false
  commit('Railing on edge', (draft) => void (draft.railings[railing.id] = { ...railing, along: { ...along } }))
  return true
}

/** v55 (SPEC v55 rule 42): why no picture changes one that is made by what it follows. */
export const STAYS_SCREEN = 'It follows another part, so it stays a Screen'

/** (v36 E2 review) a screen with no length to it is one nobody could pick */
export const TOO_SHORT = 'It is too short to be a Screen'

/** Commits each changed railing, and the tool's next is as high as the last (rememberRailing); none when it is the same. */
function edit(label: string, ids: Ids, to: (railing: Railing, doc: HouseDoc) => Railing | string): void {
  const last = editEach(label, 'railing', ids, (railing, doc) => {
    const next = to(railing, doc)
    return typeof next !== 'string' && next.kind === 'screen' && railing.kind !== 'screen' && !hasScreenLength(railing.nodes) ? TOO_SHORT : next
  }).at(-1)
  if (last) rememberRailing(last)
}

/** v55 (SPEC v55 rule 39): another picture picked for a railing: one commit. */
export const setRailingLook = (ids: Ids, look: RailingLook): void => edit('Style', ids, (railing, doc) => (followerOfSelection(doc, { kind: 'railing', id: railing.id }) ? STAYS_SCREEN : withLook(railing, look)))

/** One commit per change of a railing's kind, which is Plain then, or of its height, held to what its kind may be. */
export function editRailing(ids: Ids, patch: { kind?: RailingKind; height?: Given<number> }): void {
  edit('Edit railing', ids, (railing) => {
    const next = patch.kind ? withLook(railing, `plain-${patch.kind}`) : railing
    return { ...next, height: heldRailingHeight(patch.height === undefined ? railing.height : given(patch.height, railing.height), next.kind) }
  })
}

/** v55 (SPEC v55 rule 47): its height as an arrow left it, v57 or as typed for several, of which one that is never so high keeps its own: one commit. */
export const setRailingHeight = (ids: Ids, height: Given<number>): void =>
  edit('Change railing height', ids, (railing) => {
    const next = given(height, railing.height)
    const max = railingMax(railing.kind)
    return next > max + 1e-6 ? `A ${railing.kind === 'screen' ? 'screen' : isFence(railing.kind) ? 'fence' : 'railing'} is no higher than ${max.toFixed(2)} m` : { ...railing, height: heldRailingHeight(next, railing.kind) }
  })

/** The glass of a selected glass railing (SPEC v21 rule U2): one commit, "Glass", or none when it is the same. */
export function editRailingGlass(ids: Ids, glass: Glass | ((own: Glass) => Glass)): void {
  editEach('Glass', 'railing', ids, (railing) => {
    const own = glassOfItem(railing)
    const next = typeof glass === 'function' ? glass(own) : glass
    return sameGlass(own, next) ? railing : { ...railing, glass: { ...next } }
  })
}

export const NO_FREE_EDGE = 'Every edge already has a railing or a wall'
export const NO_DROP = 'No edge here drops more than 0.6 m'

/**
 * v57 (SPEC v57 rule 11): what "All round" lays on the floor or roof an edge is of: one railing round the corners along all that has neither a
 * wall nor a railing yet, however little it drops, for that is asked for here; or why there is none.
 */
export function railingsAllRound(doc: HouseDoc, { kind, id }: Pick<RailingAlong, 'kind' | 'id'>, settings: RailingSettings, newId: () => Id = () => crypto.randomUUID()): Railing[] | string {
  const made = freeEdgeRailings(doc, { kind, id }, newId, { dropMin: -Infinity }).flatMap(({ id: own, levelId, base = 0, nodes }) => newRailing(own, { levelId, base }, nodes, settings) ?? [])
  return made.length > 0 ? made : NO_FREE_EDGE
}

/** The same in one commit; a toast when there is none. */
export function addAllRound(along: RailingAlong): boolean {
  const { doc, commit } = useHouse.getState()
  const made = railingsAllRound(doc, along, useRailingSettings.getState())
  if (typeof made === 'string') {
    useUI.getState().toast(made)
    return false
  }
  commit('Railing all round', (draft) => {
    for (const railing of made) draft.railings[railing.id] = railing
  })
  return true
}

/** What free edges get: what the tool used last (SPEC v55 rule 49), and the first railing after a screen, which is none and may stand 6 m high. */
function edgeSettings(): RailingSettings {
  const settings = useRailingSettings.getState()
  return kindOfLook(settings.look) === 'screen' ? FIRST_RAILING : settings
}

export type FreeEdgeSource = { kind: 'floor' | 'roof'; id: Id } | { kind: 'slab'; levelId: Id }

/** "Railing on free edges": one for every free run of these, each asked of the house with those before it in; or why there is none. */
export function railingsForFreeEdges(doc: HouseDoc, sources: readonly FreeEdgeSource[]): Railing[] | string {
  const settings = edgeSettings()
  let now = doc
  const made: Railing[] = []
  for (const source of sources) {
    const own = freeEdgeRailings(now, source, () => crypto.randomUUID()).flatMap(({ id, levelId, base = 0, nodes }) => newRailing(id, { levelId, base }, nodes, settings) ?? [])
    made.push(...own)
    if (sources.length > 1) now = { ...now, railings: { ...now.railings, ...Object.fromEntries(own.map((railing) => [railing.id, railing])) } }
  }
  if (made.length > 0) return made
  // Free edges that drop too little get the drop's reason; none free at all gets the old one.
  return sources.some((source) => freeEdgeRailings(doc, source, () => crypto.randomUUID(), { dropMin: -Infinity }).length > 0) ? NO_DROP : NO_FREE_EDGE
}

/** The same in one commit; a toast when there is none. */
export function addFreeEdgeRailings(...sources: FreeEdgeSource[]): boolean {
  const { doc, commit } = useHouse.getState()
  const railings = railingsForFreeEdges(doc, sources)
  if (typeof railings === 'string') {
    useUI.getState().toast(railings)
    return false
  }
  commit('Railing on free edges', (draft) => {
    for (const railing of railings) draft.railings[railing.id] = railing
  })
  return true
}
