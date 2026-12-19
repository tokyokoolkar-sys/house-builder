// v15 track R: the one-commit changes a railing takes, from its tool, its card and its button. Plain functions, so the
// components beside them export components only.
import { useHouse } from '../../core/store'
import type { Glass, Id, RailingKind, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { currentLevel } from '../../core/levels'
import { clearPoints } from './railingDraft'
import { clampRailingHeight, useRailingSettings } from './railingSettings'
import { railingBaseAt, railingOf, freeEdgeRailings } from './railingPlace'
import { untextured } from '../catalog/catalogRules'
import { glassOfItem, sameGlass } from '../glass/glassModel'
import { hasScreenLength, screenFacade } from './screen/screenFace'
import type { RailingAlong } from '../../core/types'
import { alongEdge } from './railingFollow'
import { sameEdge } from './railingEdges'

/**
 * Writes the railing through the points: a railing needs two, and (v36 E2 review) a screen a length between them.
 * Returns whether it was written; when not, the points stay to go on with.
 */
export function finishRailing(points: readonly Vec2[]): boolean {
  if (points.length < 2) return false
  const { doc, commit } = useHouse.getState()
  const levelId = currentLevel().id
  const { kind, height } = useRailingSettings.getState()
  if (kind === 'screen' && !hasScreenLength(points)) return false
  const id = crypto.randomUUID()
  const railing = railingOf(id, levelId, [...points], kind, railingBaseAt(doc, levelId, points[0]), height)
  // v36 (SPEC v36 rule 14): a new screen carries the Slats pattern, shown at once.
  if (kind === 'screen') railing.facade = screenFacade()
  commit('Railing', (draft) => void (draft.railings[id] = railing))
  clearPoints()
  return true
}

export const EDGE_TAKEN = 'This edge already has a railing'

/**
 * v42 (SPEC v42 R6): Edge mode's click: a railing of the tool's kind and height along the whole edge, linked to it, in one
 * commit. None, with a toast, where a railing is already linked to that edge; none for a screen too short to stand.
 */
export function addEdgeRailing(along: RailingAlong): boolean {
  const { doc, commit } = useHouse.getState()
  const target = alongEdge(doc, along)
  if (!target) return false
  if (Object.values(doc.railings).some((r) => r.along && sameEdge(r.along, along))) {
    useUI.getState().toast(EDGE_TAKEN)
    return false
  }
  const { kind, height } = useRailingSettings.getState()
  if (kind === 'screen' && !hasScreenLength(target.nodes)) return false
  const id = crypto.randomUUID()
  const railing = { ...railingOf(id, target.levelId, target.nodes, kind, target.base, height), along: { ...along } }
  if (kind === 'screen') railing.facade = screenFacade()
  commit('Railing on edge', (draft) => void (draft.railings[id] = railing))
  return true
}

/**
 * One commit per change; none when the value is already so. v36: a railing turned into a screen with no pattern layer
 * gets the Slats pattern; turned into another kind it keeps its layer (it is not drawn) and draws as that kind.
 */
export function editRailing(id: Id, patch: { kind?: RailingKind; height?: number }): void {
  const { doc, commit } = useHouse.getState()
  const current = doc.railings[id]
  if (!current) return
  const kind = patch.kind ?? current.kind
  // v19: a fence turned back into a railing comes down to the railing's maximum.
  const next = { kind, height: clampRailingHeight(patch.height ?? current.height, kind) }
  if (next.kind === current.kind && next.height === current.height) return
  // v36 E2 review: a railing of no length is not made a screen (it would draw nothing and could not be picked).
  if (next.kind === 'screen' && current.kind !== 'screen' && !hasScreenLength(current.nodes)) return
  const pattern = kind === 'screen' && current.facade?.kind !== 'pattern' ? screenFacade() : null
  commit('Edit railing', (draft) => {
    draft.railings[id].kind = next.kind
    draft.railings[id].height = next.height
    if (pattern) draft.railings[id].facade = pattern
    // v40 (SPEC v40 rule 5): a screen draws its kind and its card has no finish rows, so it drops the texture.
    if (next.kind === 'screen') draft.railings[id].finish = untextured(draft.railings[id].finish)
  })
}

/** The glass of a selected glass railing (SPEC v21 rule U2): one commit, "Glass", or none when it is the same. */
export function editRailingGlass(id: Id, glass: Glass): void {
  const { doc, commit } = useHouse.getState()
  const railing = doc.railings[id]
  if (!railing || sameGlass(glassOfItem(railing), glass)) return
  commit('Glass', (draft) => void (draft.railings[id].glass = { ...glass }))
}

export const NO_FREE_EDGE = 'Every edge already has a railing or a wall'
export const NO_DROP = 'No edge here drops more than 0.6 m'

/** "Railing on free edges": one commit for every free run of the floor or flat roof; a toast when there is none. */
export function addFreeEdgeRailings(source: { kind: 'floor' | 'roof'; id: Id } | { kind: 'slab'; levelId: Id }): boolean {
  const { doc, commit } = useHouse.getState()
  const railings = freeEdgeRailings(doc, source, () => crypto.randomUUID())
  if (railings.length === 0) {
    // Free edges that drop too little get the drop's reason; none free at all gets the old one.
    const free = freeEdgeRailings(doc, source, () => crypto.randomUUID(), { dropMin: -Infinity }).length > 0
    useUI.getState().toast(free ? NO_DROP : NO_FREE_EDGE)
    return false
  }
  commit('Railing on free edges', (draft) => {
    for (const railing of railings) draft.railings[railing.id] = railing
  })
  return true
}
