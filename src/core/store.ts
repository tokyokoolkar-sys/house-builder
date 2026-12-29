import { create } from 'zustand'
import { isSimpleOutline, joinBulges, joinOverhangs } from '../features/roofs/outline'
import { resolveSmooth, smoothWithout } from '../features/roofs/smoothPoints'
import { isLotEmpty } from './bulldoze'
import { GROUND_LEVEL_ID, HISTORY_LIMIT, MIN_SHAPE_NODES } from './constants'
import { emptyDoc } from './doc'
import { isSimplePolygon } from './geometry'
import type { HouseDoc, Id, RoomSelection, Selection, ShapeKind } from './types'
import { isEditing, useUI } from './ui'
import { assertNoVirtual } from './virtual'
import { lockedLot, objectCount, selectableIn } from './lockFlags'
import { dropMissingMembers } from '../features/repeat/members'
import { settleBends } from '../features/shapes/attach'
import { settleJoins } from '../features/shapes/join/joins'
import { pullBackFromPlainEnds } from '../features/openings/cornerEnd'
import { keepOpenings } from '../features/openings/stand'
import { recordsOf } from './collections'
import { useLastPointer } from './pointer'
import { changedLists, keepUntouched, letGo, publish, sealInTests, sharesTheRest, startAnew } from './untouched'
import { settleWraps } from '../features/facade/wrap/settle'
import { followEdges } from '../features/railings/railingFollow'
import { dropStaleFollowers } from '../features/follow/links'
import { settleFollowers } from '../features/follow/settle'
import { removedDormersMessage } from '../features/roofs/dormers'
import { NO_ROOM_ON_ROOF, removedCutsMessage, settleHosted } from '../features/shapes/hosted'
import { roomAt } from '../features/rooms/roomFinish'
import { roomsFor } from '../features/walls/useRooms'
import { followActiveLevel, keepActiveLevel } from './levels'

interface HistoryEntry {
  /** what the commit did, e.g. "Delete wall" */
  label: string
  doc: HouseDoc
}

interface HouseState {
  /** Read-only. Change it through commit(). */
  doc: HouseDoc
  past: HistoryEntry[]
  future: HistoryEntry[]
  canUndo: boolean
  canRedo: boolean
  /** The only way to change the doc. Call exactly once per user action. */
  commit: (label: string, mutate: (draft: HouseDoc) => void) => void
  undo: () => void
  redo: () => void
  /** Replaces the doc and clears history. */
  load: (doc: HouseDoc) => void
  /** Also deletes the wall's openings and the shapes attached to it, in one commit. */
  deleteWall: (id: Id) => void
  /** False (and nothing changes) if the shape would drop below 3 nodes. */
  deleteShapeNode: (kind: ShapeKind, id: Id, index: number) => boolean
  deleteSelection: () => void
  /**
   * The bulldozer (SPEC v6 Q16): one commit, "Clear the lot", leaving only the ground at 3 m and the custom colours.
   * The active level goes back to the ground and the selection is dropped; the camera is not touched.
   * False (and nothing changes) on a lot that is already empty.
   */
  clearLot: () => boolean
}

const stacks = (past: HistoryEntry[], future: HistoryEntry[]) => ({
  past,
  future,
  canUndo: past.length > 0,
  canRedo: future.length > 0,
})

const exists = (doc: HouseDoc, { kind, id }: Selection) => Object.hasOwn(recordsOf(doc, kind), id)
/** v57: a room is what its walls close there. */
const closedAt = (doc: HouseDoc, { levelId, at }: RoomSelection) => roomAt(roomsFor(doc, levelId), at) !== undefined

/**
 * What goes with a deleted wall: the shapes attached to it (SPEC v10 Q14). v44: its openings go with their last wall
 * (keepOpenings, once every wall of the commit is gone).
 */
function dropWallDependents(draft: HouseDoc, wallId: Id): void {
  for (const shape of Object.values(draft.shapes)) if (shape.attach?.wallId === wallId) delete draft.shapes[shape.id]
}

/** A repeat goes with its members (SPEC v12 rule 3); walls take what they carry. */
function dropRepeat(draft: HouseDoc, repeatId: Id): void {
  const repeat = draft.repeats[repeatId]
  if (!repeat) return
  for (const { kind, id } of repeat.members) {
    delete recordsOf(draft, kind)[id]
    if (kind === 'wall') dropWallDependents(draft, id)
  }
  delete draft.repeats[repeatId]
}

/** Deletes one object: a wall with what it carries, a repeat with its members. Then a member gone leaves its repeat (rule 4). */
function dropObject(draft: HouseDoc, { kind, id }: Selection): void {
  if (kind === 'repeat') dropRepeat(draft, id)
  else delete recordsOf(draft, kind)[id]
  if (kind === 'wall') dropWallDependents(draft, id)
}

export const useHouse = create<HouseState>()((set, get) => ({
  doc: publish(emptyDoc()),
  ...stacks([], []),

  commit: (label, mutate) => {
    // View mode edits nothing (SPEC v8.1 Q6): a drag released or a paste landing after V is dropped here.
    if (useUI.getState().viewing) return
    const { doc, past } = get()
    // Published docs are never mutated: the change happens on a copy.
    const draft = structuredClone(doc)
    mutate(draft)
    // v48 (SPEC v48 rule 2): followers worked out again from their sources, before linked railings, so a railing on a
    // follower follows its new shape; all in the same undo step.
    const settled = settleFollowers(doc, draft)
    // v42 (SPEC v42 R6): railings linked to an edge follow it (or let go of it) in the same undo step.
    followEdges(doc, draft)
    // v50 (SPEC v50 rules 7 and 14): shapes on a floor or a roof go with it, once every floor and roof is as it will be.
    const onFloors = settleHosted(doc, draft)
    // v50 (SPEC v50 rule 16): what the knife drew on a curved wall follows its curve.
    settleBends(doc, draft)
    // v38 (SPEC v38 rules 16, 17 and 19): a wrap's faces edited together and re-formed, in the same undo step.
    settleWraps(doc, draft)
    // v12: copies are shown, never stored.
    if (import.meta.env.DEV) assertNoVirtual(draft)
    if (onFloors.refusedCuts) useUI.getState().toast(NO_ROOM_ON_ROOF)
    if (onFloors.removedCuts) useUI.getState().toast(removedCutsMessage(onFloors.removedCuts))
    // A change that changes nothing (a shape turned that its wall holds, say) is no undo step.
    const changed = changedLists(doc, draft)
    if (changed.length === 0) return
    // v55: after a change of stairs or railings alone every other list is the old house's own, and so is every item that stayed
    // the same. Else (v44) fresh records, so nothing read from the draft while it was being changed is read again for the new
    // house (openings/runs.ts keeps its readings by record); v46: floors and columns too (floors/blend.ts and roundness.ts keep
    // readings by house and check these records).
    const sharing = sharesTheRest(changed)
    const next = sharing
      ? keepUntouched(doc, draft, changed)
      : startAnew(
          Object.assign(draft, {
            walls: { ...draft.walls },
            openings: { ...draft.openings },
            levels: [...draft.levels],
            roofs: { ...draft.roofs },
            floors: { ...draft.floors },
            columns: { ...draft.columns },
          }),
        )
    // Where the lists are shared the history keeps the house itself: nothing writes to a published one (the tests freeze them), and
    // an undo that brings back the very house it was finds all that was worked out for it. Else a copy, without all that.
    const steps = [...past, { label, doc }].slice(-HISTORY_LIMIT)
    set({ doc: publish(next), ...stacks(sharing ? steps : letGo(steps), []) })
    // v49 (round 1 Q4): a roof that follows, reshaped so a dormer no longer fits, says so as a roof's own edit does.
    if (settled.removedDormers) useUI.getState().toast(removedDormersMessage(settled.removedDormers))
  },

  undo: () => {
    const { doc, past, future } = get()
    const entry = past.at(-1)
    if (!entry) return
    useUI.getState().setHoveredNode(null)
    useUI.getState().setPickedNode(null)
    set({ doc: publish(entry.doc), ...stacks(past.slice(0, -1), [...future, { label: entry.label, doc }]) })
  },

  redo: () => {
    const { doc, past, future } = get()
    const entry = future.at(-1)
    if (!entry) return
    useUI.getState().setHoveredNode(null)
    useUI.getState().setPickedNode(null)
    set({ doc: publish(entry.doc), ...stacks([...past, { label: entry.label, doc }], future.slice(0, -1)) })
  },

  load: (doc) => {
    // v26: a value with no non-empty levels list is no house. Loading it would break a level subscriber later, so nothing
    // changes and one warning says why.
    if (!Array.isArray(doc?.levels) || doc.levels.length === 0) {
      console.warn('Not loaded: the value has no levels, so it is not a house')
      return
    }
    useUI.setState({ selection: null, selected: [], hoveredNode: null, pickedNode: null })
    const loaded = structuredClone(doc)
    // v38: a file's wraps re-formed as an edit would leave them.
    settleWraps(null, loaded)
    // v48 (SPEC v48 rule 1): a follower whose source is gone, or a part naming no follower, lets go; nothing moves.
    dropStaleFollowers(loaded)
    // v42 (SPEC v42 R6): a link whose railing does not lie on its edge lets go; nothing moves.
    followEdges(null, loaded)
    // v50: a shape on a floor or a roof stands at its height as this app draws it.
    settleHosted(null, loaded)
    set({ doc: publish(loaded), ...stacks([], []) })
  },

  deleteWall: (id) => {
    if (!Object.hasOwn(get().doc.walls, id)) return
    const before = get().doc
    get().commit('Delete wall', (draft) => {
      delete draft.walls[id]
      dropWallDependents(draft, id)
      keepOpenings(before, draft)
      dropMissingMembers(draft)
      // v16: a corner end the wall took with it lets go of the windows that ended there.
      pullBackFromPlainEnds(draft, before)
    })
  },

  deleteShapeNode: (kind, id, index) => {
    const collection = `${kind}s` as const
    const shapes = get().doc[collection]
    if (!Object.hasOwn(shapes, id) || index < 0 || index >= shapes[id].nodes.length) return false
    if (shapes[id].nodes.length <= MIN_SHAPE_NODES) {
      useUI.getState().toast('A shape needs at least 3 points')
      return false
    }
    const roof = kind === 'roof' ? get().doc.roofs[id] : null
    // A gable is defined only on its 4-point rectangle; any deletion breaks it.
    if (roof?.style === 'gable') {
      useUI.getState().toast('Gable roofs need exactly 4 points')
      return false
    }
    // v15: a shed and a butterfly stand on the same rectangle (SPEC v15 rules 13, 14).
    if (roof?.style === 'shed' || roof?.style === 'butterfly') {
      useUI.getState().toast(`${roof.style === 'shed' ? 'Shed' : 'Butterfly'} roofs need exactly 4 points`)
      return false
    }
    // Any deletion leaves a straight edge, which is no part of a circle.
    if (roof?.style === 'cone') {
      useUI.getState().toast("A cone roof can't lose a point")
      return false
    }
    // Removing a point can fold the outline onto itself or flatten it. A roof is judged
    // with its curves; its 2-point form needs two of them, which the check above never leaves.
    const kept = shapes[id].nodes.filter((_, i) => i !== index)
    // v19: a floor with curved edges is judged with them too, as a roof is; v39 a void's too.
    const bent = kind === 'roof' ? roof?.bulges : kind === 'floor' ? get().doc.floors[id]?.bulges : get().doc.voids[id]?.bulges
    // v46 (SPEC v46 rules 3, 9): a floor's and a flat roof's curves through the Smooth points left are judged too.
    const smoothKept = smoothWithout(kind === 'roof' ? (roof?.style === 'flat' ? roof.smooth : undefined) : kind === 'floor' ? get().doc.floors[id]?.smooth : undefined, index)
    const keptBulges = bent ? joinBulges(bent, index) : kept.map(() => 0)
    const drawn = resolveSmooth(kept, keptBulges, smoothKept)
    if (!(bent || smoothKept ? isSimpleOutline(drawn.nodes, drawn.bulges) : isSimplePolygon(kept))) {
      useUI.getState().toast("Removing that point would make the shape cross itself")
      return false
    }
    get().commit(`Delete ${kind} point`, (draft) => {
      draft[collection][id].nodes.splice(index, 1)
      // The two edges that met at the point become one straight edge, at the earlier edge's index,
      // and it keeps that edge's overhang.
      if (kind === 'roof') {
        draft.roofs[id].bulges = joinBulges(draft.roofs[id].bulges, index)
        draft.roofs[id].overhangs = joinOverhangs(draft.roofs[id].overhangs, index)
      }
      // v19: a floor keeps one bulge per edge, and none at all once every edge is straight (as the save writes it);
      // v39 a void too.
      const floor = kind === 'floor' ? draft.floors[id] : kind === 'void' ? draft.voids[id] : undefined
      if (floor?.bulges) {
        const bulges = joinBulges(floor.bulges, index)
        if (bulges.some((b) => b !== 0)) floor.bulges = bulges
        else delete floor.bulges
      }
      // v46 (SPEC v46 rule 3): a point's Smooth goes with it; none left, none stored.
      const shape = kind === 'roof' ? draft.roofs[id] : kind === 'floor' ? draft.floors[id] : undefined
      if (shape?.smooth) {
        const smooth = smoothWithout(shape.smooth, index)
        if (smooth) shape.smooth = smooth
        else delete shape.smooth
      }
    })
    // The indices after this one have shifted, so the old hover (and the finger's pick) is wrong.
    useUI.getState().setHoveredNode(null)
    useUI.getState().setPickedNode(null)
    return true
  },

  deleteSelection: () => {
    // v20 rule 5: a node a finger picked in edit mode goes first, as the hovered one does under the Delete key. The
    // card's Delete comes here; only a finger ever picks one.
    const { pickedNode } = useUI.getState()
    if (pickedNode && isEditing(useUI.getState())) {
      get().deleteShapeNode(pickedNode.kind, pickedNode.id, pickedNode.index)
      return
    }
    const { selection, selected, setSelection } = useUI.getState()
    // A group goes in one commit; a wall takes its openings with it (SPEC v8 Q18).
    if (selected.length > 1) {
      const doc = get().doc
      const gone = selected.filter((one) => exists(doc, one))
      if (gone.length > 0) {
        get().commit(`Delete ${gone.length} objects`, (draft) => {
          for (const one of gone) dropObject(draft, one)
          keepOpenings(doc, draft)
          dropMissingMembers(draft)
          pullBackFromPlainEnds(draft, doc)
          // v16 rule 18: a join left with one member lets go of it in the same step.
          settleJoins(draft)
        })
      }
      setSelection(null)
      return
    }
    if (!selection) return
    const { kind, id } = selection
    if (exists(get().doc, selection)) {
      if (kind === 'wall') get().deleteWall(id)
      else {
        const before = get().doc
        get().commit(`Delete ${kind}`, (draft) => {
          dropObject(draft, selection)
          keepOpenings(before, draft)
          dropMissingMembers(draft)
          settleJoins(draft)
        })
      }
    }
    setSelection(null)
  },

  clearLot: () => {
    if (isLotEmpty(get().doc)) return false
    // Locked objects, and what they stand on, stay (SPEC v14 rule 4).
    const kept = lockedLot(get().doc, emptyDoc())
    // Only locked objects would be left, and nothing would go: there is no step to commit.
    if (kept && objectCount(kept) === objectCount(get().doc)) {
      useUI.getState().toast('Only locked objects are left')
      return false
    }
    // v23 (SPEC v23 23c): the street around the lot stays; the rest of the site goes back to the default, as before.
    const context = get().doc.site.context
    get().commit('Clear the lot', (draft) => {
      const base = kept ?? emptyDoc()
      Object.assign(draft, base, { customColors: draft.customColors, site: context ? { ...base.site, context } : base.site })
    })
    const ui = useUI.getState()
    ui.setActiveLevel(GROUND_LEVEL_ID)
    ui.setSelection(null)
    if (kept) ui.toast('Locked objects were kept')
    return true
  },
}))

// Nor to one a test put there itself.
if (import.meta.env.MODE === 'test') useHouse.subscribe((state) => sealInTests(state.doc))

// Whatever removed it (delete, undo, a feature's commit), a missing object cannot stay selected.
useHouse.subscribe((state, previous) => {
  const { selected, setSelected } = useUI.getState()
  const kept = selected.filter((one) => {
    if (one.kind !== 'room') return exists(state.doc, one)
    // v57: the house has a record of a room only once it has a colour, and one without any stays when it is named; one put back does not.
    return closedAt(state.doc, one) && (exists(state.doc, one) || !exists(previous.doc, one))
  })
  if (kept.length !== selected.length) setSelected(kept)
  refilterSelection(state.doc)
})

/** A locked or hidden object lets go of the selection, whatever changed the house: undo, redo, a lock made elsewhere (SPEC v14 rule 8). */
function refilterSelection(doc: HouseDoc): void {
  const ui = useUI.getState()
  if (ui.selected.length === 0) return
  const kept = ui.selected.filter((one) => selectableIn(doc, one))
  if (kept.length !== ui.selected.length) ui.setSelected(kept)
}

// v20 rule 5: a picked node is a finger's, on the object it was picked on. Once a mouse or pen presses, or the selection
// moves to another object, it is let go, so it never wins the Delete key or the card's Delete over what the mouse chose.
useLastPointer.subscribe((state, previous) => {
  if (state.kind !== previous.kind && state.kind !== 'touch' && useUI.getState().pickedNode) useUI.getState().setPickedNode(null)
})
const selectionKey = (state: { selection: Selection | null; selected: Selection[] }) => JSON.stringify([state.selection, state.selected])
useUI.subscribe((state, previous) => {
  if (!state.pickedNode || (state.selection === previous.selection && state.selected === previous.selected)) return
  if (selectionKey(state) !== selectionKey(previous)) state.setPickedNode(null)
})

// The levels' followers (core/levels), subscribed here last, as they were when levels subscribed them itself (after
// the store's own), so that the store's imports may import levels.
useHouse.subscribe((state) => keepActiveLevel(state.doc))
useHouse.subscribe(followActiveLevel)
useUI.subscribe(followActiveLevel)
