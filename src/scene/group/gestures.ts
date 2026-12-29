// What the pointer does with a group under the select tool (SPEC v8 Q11–Q15): Shift-click, the box,
// sliding and the turning ring (v57: without Edit mode too, SPEC v57 rule 17). No DOM and no three.js here: the scene
// layer hands in the events and a View, and keeps from the rest of the app whatever these say they took.
import { create } from 'zustand'
import { extractGroup, insertClip, isEmptyClip, QUARTER_ONLY, type Clip, type Landed, type Placement } from '../../core/group'
import { clipCentre, moveGroup, movingClip, rotateGroup, usePlacing } from '../../core/groupActions'
import { activeLevel, levelBase } from '../../core/levels'
import { fineHeld } from '../../core/noSnap'
import { sameSelection, type PickTag } from '../../core/pick'
import { useHouse } from '../../core/store'
import type { HouseDoc, Id, Selection, Vec2 } from '../../core/types'
import { isEditing, useUI } from '../../core/ui'
import { addHeld } from '../../core/stickyKeys'
import { roomSelectionAt } from '../../features/rooms/roomFinish'
import { followingNote } from '../../features/follow/group'
import { useDormerPlacing } from '../../features/roofs/dormerEdit'
import { heldDormer } from '../../features/roofs/heldDormer'
import { boxSelection, type Project } from './boxSelect'
import { nearPath, rectOf, ringOf, snapOffset, turnAngle, turnDegrees, type Rect, type Ring, type Screen } from './math'
import { recordsOf } from '../../core/collections'
import { selectableIn } from '../../core/lockFlags'
import { clickSlop, isTouch, touchScale } from '../../core/pointer'

/** how near the pointer has to be to the ring to take hold of it: v57 plainly on it, for it is always there now */
const RING_REACH_PX = 6
const RING_STEPS = 64
/** a press this soon and this near after a click is the second of a double-click */
const DOUBLE_MS = 500
/** how near a second press must be to the first to count as its double-click: a finger is less exact than a mouse */
const doublePx = (): number => (isTouch() ? 24 : 6)

/** What lies under a screen point. */
export interface Under {
  /** an arrow, a node dot or another handle is there, and the press is its own */
  handle: boolean
  /** v57: a ring that turns the shape selected is there; without Shift the press is its own */
  ring?: boolean
  /** the nearest object */
  tag: PickTag | null
  /** where on it the ray hit, in plan */
  point: Vec2 | null
}

export interface View {
  under: (at: Screen) => Under
  /** the point of the level floor at height y under a screen point; null above the horizon */
  onPlane: (at: Screen, y: number) => Vec2 | null
  project: Project
}

export interface Pointer extends Screen {
  button: number
  buttons: number
  shiftKey: boolean
  timeStamp: number
  isPrimary: boolean
}

interface Preview {
  clip: Clip
  placement: Placement
  invalid: boolean
  /** the house with the group where it is now; none before its first move, nor where it cannot go */
  landed?: Landed
}
export type Drag = Preview & ({ kind: 'slide' } | { kind: 'turn'; degrees: number })

/** What the layer draws. */
export const useGroupDrag = create<{ drag: Drag | null; box: Rect | null; ringHover: boolean }>()(() => ({
  drag: null,
  box: null,
  ringHover: false,
}))

type Intent =
  | { kind: 'box' }
  /** on an object: a drag slides the group when `slides`, a Shift-click adds or removes `toggle` */
  | { kind: 'object'; slides: { levelId: Id } | null; toggle: Selection | null }
  | { kind: 'turn' }

/** a drag past the slop; the doc it started on, so an undo or a delete ends it */
type Live =
  | { kind: 'slide'; doc: HouseDoc; clip: Clip; y: number; grab: Vec2 }
  | { kind: 'turn'; doc: HouseDoc; clip: Clip; ring: Ring; grab: Vec2; quarterOnly: boolean }

interface Session {
  from: Screen
  intent: Intent
  selected: Selection[]
  /** the house at the press: a drag that starts after it changed (an undo, say) is not the one pressed for */
  doc: HouseDoc
  moved: boolean
  live: Live | null
}

function levelOfSelection(doc: HouseDoc, one: Selection): Id | undefined {
  if (one.kind === 'room') return one.levelId
  if (one.kind === 'opening') return doc.walls[doc.openings[one.id]?.wallId]?.levelId
  if (one.kind === 'repeat') {
    // A repeat stands where its first member does (v12).
    const first = doc.repeats[one.id]?.members[0]
    return first && levelOfSelection(doc, first)
  }
  return recordsOf(doc, one.kind)[one.id]?.levelId
}

let cache: { doc: HouseDoc; selected: Selection[]; clip: Clip } | null = null
/** What moves and turns with the selection, copied once per doc and selection: the pointer asks on every move. */
export function groupClip(doc: HouseDoc, selected: Selection[]): Clip {
  if (cache?.doc !== doc || cache.selected !== selected) cache = { doc, selected, clip: movingClip(doc, selected) }
  return cache.clip
}

let ringCache: { doc: HouseDoc; selected: Selection[]; ring: Ring | null } | null = null
/**
 * v57 (SPEC v57 rules 16 and 17): the ring that turns what is selected, wherever something selected can turn; null else. The one
 * place that says so, for what draws it, what catches it and the bar that keeps clear of it. The same ring for as long as neither
 * the house nor the selection changes.
 */
export function turningRing(): Ring | null {
  const { tool, viewing, selected } = useUI.getState()
  if (tool !== 'select' || viewing || selected.length === 0 || usePlacing.getState().placing) return null
  // While a dormer is held the ring of its roof waits (SPEC v57 rule 18), and while a new one is to be placed there.
  if (heldDormer() || useDormerPlacing.getState().roofId !== null) return null
  // A column looks the same however it is turned, or takes quarter turns that change nothing; among others it goes round with them.
  if (selected.length === 1 && selected[0].kind === 'column') return null
  // Nor has a room one, painted or not: only its walls turn it, and it goes round among them.
  if (selected.every(({ kind }) => kind === 'room')) return null
  const { doc } = useHouse.getState()
  if (ringCache?.doc !== doc || ringCache.selected !== selected) {
    // What moves with the selection leaves out followers' parts (movingClip); hidden or locked, nothing of it has a handle.
    ringCache = { doc, selected, ring: selected.some((one) => selectableIn(doc, one)) ? ringOf(doc, groupClip(doc, selected)) : null }
  }
  return ringCache.ring
}

/** Whether a screen point is near enough the turning ring to take hold of it; false when there is no ring. */
export function ringUnder(view: View, at: Screen): boolean {
  const ring = turningRing()
  if (!ring) return false
  const path = Array.from({ length: RING_STEPS + 1 }, (_, i) => {
    const a = (i / RING_STEPS) * Math.PI * 2
    return view.project({ x: ring.centre.x + ring.radius * Math.cos(a), y: ring.y, z: ring.centre.z + ring.radius * Math.sin(a) })
  })
  return nearPath(at, path, RING_REACH_PX * touchScale())
}

export function createGestures(view: View) {
  let session: Session | null = null
  /** the click that follows a press we took is not for the objects or the ground */
  let swallow = false
  let lastTap: (Screen & { timeStamp: number }) | null = null
  /** the ring the pointer is on, when it is */
  let hovered: Ring | null = null

  const drop = () => {
    session = null
    useGroupDrag.setState({ drag: null, box: null })
  }

  const stale = ({ selected, live }: Session) =>
    useUI.getState().tool !== 'select' ||
    useUI.getState().selected !== selected ||
    usePlacing.getState().placing !== null ||
    (live !== null && useHouse.getState().doc !== live.doc)
  const check = () => {
    if (session && stale(session)) drop()
    // Another ring, or none, is not lit by a pointer that was on the last one.
    if (useGroupDrag.getState().ringHover && turningRing() !== hovered) useGroupDrag.setState({ ringHover: false })
  }
  const watching = [useHouse.subscribe(check), useUI.subscribe(check), usePlacing.subscribe(check)]

  const onRing = (at: Screen): boolean => ringUnder(view, at)

  /** What of the house is there, whether it is selected, and whether a press on it is its own although the ring passes over it. */
  const thingAt = ({ tag, point }: Under, { shiftKey }: Pointer) => {
    const { doc } = useHouse.getState()
    const ui = useUI.getState()
    const { selected } = ui
    const picked = !tag ? undefined : 'selection' in tag ? tag.selection : point ? roomSelectionAt(doc, tag.room.levelId, point) : undefined
    const member = picked !== undefined && selected.some((one) => sameSelection(doc, one, picked))
    // A lone opening, column, stair, shape or piece of furniture keeps its own drag; v57: without Edit mode everything selected
    // keeps its press, for there the ring stands round it all the time.
    const ownDrag = selected.length === 1 && ['opening', 'column', 'stair', 'shape', 'furniture'].includes(picked?.kind ?? '') && !shiftKey
    return { picked, member, keeps: member && (ownDrag || !isEditing(ui)) }
  }

  /** What a press means; null when it is none of ours. */
  const intentOf = (press: Pointer): Intent | null => {
    const under = view.under(press)
    const { handle, ring, tag } = under
    // v57: with Shift a press is never a ring's: a click adds what is there, a drag draws the box.
    const adds = addHeld(press)
    if (handle || (ring && !adds)) return null
    const { doc } = useHouse.getState()
    const { selected } = useUI.getState()
    const { picked, member, keeps } = thingAt(under, press)
    if (!keeps && !adds && onRing(press)) return { kind: 'turn' }
    // v20 rule 6: in Orbit one finger on empty ground turns the view, so it draws no box there.
    if (!tag) return isTouch() && useUI.getState().cameraMode === 'orbit' ? null : { kind: 'box' }
    if (!picked) return null
    // A single opening, column or stair keeps its own drag (SPEC v8, rules settled in phase A).
    // v12: a repeat slides whatever its members are.
    const kindSlides = selected.length > 1 || selected[0]?.kind === 'repeat' || ['wall', 'floor', 'void', 'roof'].includes(picked.kind)
    const again =
      lastTap !== null &&
      press.timeStamp - lastTap.timeStamp < DOUBLE_MS &&
      Math.hypot(press.x - lastTap.x, press.y - lastTap.y) < doublePx()
    const levelId = levelOfSelection(doc, picked)
    const slides = member && kindSlides && !again && levelId && !isEmptyClip(extractGroup(doc, selected).clip) ? { levelId } : null
    const toggle = adds ? picked : null
    return slides || toggle ? { kind: 'object', slides, toggle } : null
  }

  /** The press has travelled: what is dragged from here on, or null for nothing. */
  const begin = ({ intent, from, selected, doc: pressedOn }: Session): Live | null => {
    const { doc } = useHouse.getState()
    if (doc !== pressedOn) return null
    // v13: a lone platform goes with what stands on it (SPEC v13 rule 12, v14 rule 3).
    const clip = groupClip(doc, selected)
    // v48 (SPEC v48 rule 6): a follower's part moves and turns only with its source; alone, the toast says why.
    const note = followingNote(doc, selected)
    if (note && (intent.kind === 'turn' || (intent.kind === 'object' && intent.slides))) {
      useUI.getState().toast(note)
      return null
    }
    if (intent.kind === 'turn') {
      const ring = ringOf(doc, clip)
      const grab = ring && view.onPlane(from, ring.y)
      if (!ring || !grab) return null
      const quarterOnly = clip.stairs.length > 0 || clip.columns.some((c) => c.section === 'square')
      if (quarterOnly) useUI.getState().toast(QUARTER_ONLY)
      useGroupDrag.setState({ drag: { kind: 'turn', degrees: 0, clip, placement: { centre: ring.centre, angle: 0 }, invalid: false } })
      return { kind: 'turn', doc, clip, ring, grab, quarterOnly }
    }
    if (intent.kind !== 'object' || !intent.slides) return null
    const y = levelBase(doc, intent.slides.levelId)
    const grab = view.onPlane(from, y)
    if (!grab) return null
    const placement = { centre: { x: 0, z: 0 }, offset: { x: 0, z: 0 } }
    useGroupDrag.setState({ drag: { kind: 'slide', clip, placement, invalid: false } })
    return { kind: 'slide', doc, clip, y, grab }
  }

  const follow = (live: Live, event: Pointer) => {
    const now = view.onPlane(event, live.kind === 'slide' ? live.y : live.ring.y)
    const { drag } = useGroupDrag.getState()
    if (!now || !drag) return
    let next: Drag
    if (live.kind === 'slide') {
      const offset = snapOffset({ x: now.x - live.grab.x, z: now.z - live.grab.z }, fineHeld(event))
      const was = drag.placement.offset!
      if (offset.x === was.x && offset.z === was.z) return
      next = { ...drag, placement: { centre: { x: 0, z: 0 }, offset } }
    } else {
      const degrees = turnDegrees(turnAngle(live.ring.centre, live.grab, now), fineHeld(event), live.quarterOnly)
      if (drag.kind !== 'turn' || degrees === drag.degrees) return
      next = { ...drag, degrees, placement: { centre: clipCentre(live.clip), angle: (degrees * Math.PI) / 180 } }
    }
    const landing = insertClip(live.doc, live.clip, next.placement, { replace: true })
    next.landed = 'doc' in landing ? landing : undefined
    next.invalid = !next.landed
    useGroupDrag.setState({ drag: next })
  }

  const toggle = (picked: Selection) => {
    const { doc } = useHouse.getState()
    const { selected, setSelected } = useUI.getState()
    const rest = selected.filter((one) => !sameSelection(doc, one, picked))
    setSelected(rest.length < selected.length ? rest : [...selected, picked])
  }

  const boxed = (from: Screen, event: Pointer) => {
    const { doc } = useHouse.getState()
    const { activeLevelId, selected, setSelected } = useUI.getState()
    const found = boxSelection(doc, activeLevel(doc, activeLevelId).id, rectOf(from, event), view.project)
    if (!addHeld(event)) return setSelected(found)
    const added = found.filter((one) => !selected.some((other) => sameSelection(doc, one, other)))
    if (added.length > 0) setSelected([...selected, ...added])
  }

  return {
    /** True when the press is ours alone. */
    down(event: Pointer): boolean {
      // A second finger is the camera's: give up what the first was doing.
      if (!event.isPrimary) {
        drop()
        return false
      }
      if (event.button !== 0) return false
      drop()
      swallow = false
      if (useUI.getState().tool !== 'select' || usePlacing.getState().placing) return false
      const intent = intentOf(event)
      if (!intent) return false
      session = { from: { x: event.x, y: event.y }, intent, selected: useUI.getState().selected, doc: useHouse.getState().doc, moved: false, live: null }
      // A plain press on an object or on nothing goes on to the features, so that a click still
      // selects or clears as it always did; v57: also one on the ring, which is only turned by a drag. Shift-click is ours from the start.
      swallow = intent.kind === 'object' && intent.toggle !== null
      return swallow
    },

    /** True when a drag of ours has the move. */
    move(event: Pointer): boolean {
      // Right and middle drags belong to the camera.
      if (!session || event.buttons & ~1) return false
      // The button is no longer down, so the release went unseen: abandon, commit nothing.
      if (!(event.buttons & 1)) {
        drop()
        return false
      }
      if (!session.moved) {
        if (Math.hypot(event.x - session.from.x, event.y - session.from.y) <= clickSlop()) return false
        session.moved = true
        swallow ||= session.intent.kind !== 'object'
        session.live = session.intent.kind === 'box' ? null : begin(session)
        swallow ||= session.live !== null
      }
      if (session.intent.kind === 'box') useGroupDrag.setState({ box: rectOf(session.from, event) })
      else if (session.live) follow(session.live, event)
      return swallow
    },

    up(event: Pointer): void {
      const held = session
      if (!held || event.button > 0) return
      const { drag } = useGroupDrag.getState()
      // Cleared first: what follows changes the stores this session watches.
      drop()
      const { intent, moved, live, from } = held
      if (!moved) {
        if (intent.kind === 'object' && intent.slides) lastTap = { x: event.x, y: event.y, timeStamp: event.timeStamp }
        if (intent.kind === 'object' && intent.toggle) toggle(intent.toggle)
        return
      }
      if (intent.kind === 'box') return boxed(from, event)
      if (!live || !drag) return
      if (drag.kind === 'turn') {
        if (drag.degrees % 360 !== 0) rotateGroup(drag.placement.angle!)
      } else {
        const offset = drag.placement.offset!
        if (offset.x !== 0 || offset.z !== 0) moveGroup(offset)
      }
    },

    /** True when the click that follows a press is to be kept from everything else. */
    click(): boolean {
      const taken = swallow
      swallow = false
      return taken
    },

    /** The ring brightens under the pointer. */
    hover(event: Pointer): void {
      if (session) return
      // The ring first: raycasting the whole house on every move would be wasted away from it.
      const under = event.buttons === 0 && !addHeld(event) && onRing(event) ? view.under(event) : null
      const ringHover = under !== null && !under.handle && !under.ring && !thingAt(under, event).keeps
      hovered = ringHover ? turningRing() : null
      if (ringHover !== useGroupDrag.getState().ringHover) useGroupDrag.setState({ ringHover })
    },

    /** Escape, a lost pointer, a lost window: no commit. True when something was under way. */
    cancel(): boolean {
      const busy = session !== null
      drop()
      return busy
    },

    dispose(): void {
      drop()
      useGroupDrag.setState({ ringHover: false })
      for (const stop of watching) stop()
    },
  }
}

export type Gestures = ReturnType<typeof createGestures>
