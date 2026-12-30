// The railing tool (SPEC v15 rules 6 and 14, SPEC v55 rule 48). With no point set, the edge of a floor, platform or flat roof
// under the pointer lights up and a click lays a railing along all of it; a press that moves draws one straight piece; a click
// anywhere else sets the first point of one drawn point by point: a double-click or Enter finishes, Esc drops the points,
// Backspace takes the last one back, and a typed length (Wall's keys) puts the next point that far along from the last,
// towards the cursor. Points snap to what the object snap catches, then to the corners and edges of the level's floors and
// flat roofs. v57 (SPEC v57 rule 11): with "All round" a click on an edge takes every free one of its floor or roof, and By corners none lights up.
// Mounted only while the tool is active.
import { useFrame, useThree } from '@react-three/fiber'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Plane, Vector3, type Ray } from 'three'
import { currentLevel, levelBase, useActiveLevel } from '../../core/levels'
import { snapsOff } from '../../core/noSnap'
import { onLot } from '../../core/lot'
import { useToolKey } from '../../core/toolKeys'
import type { HouseDoc, Id, Vec2 } from '../../core/types'
import { useBar } from '../bar/barState'
import { useOtherInHand } from '../bar/otherInHand'
import { clearSnapMark, useSnapRadius } from '../snapping'
import { SizeBox } from '../sizes/SizeBox'
import { useHouse } from '../../core/store'
import { clearTypedSize, currentTypedSize, sizeKey, useTypedSize } from '../sizes/sizeStore'
import { pointAlong, shortenToLot } from '../sizes/typedSize'
import { useGroundPointer } from '../../scene/groundPointer'
import { HANDLE_RIM_COLOR } from '../../scene/handleLook'
import { Line } from '../../scene/lines/Line'
import { railingBaseAt } from './railingPlace'
import { addAllRound, addEdgeRailing, edgeTaken, finishRailing, newRailing, railingsAllRound, standsAt } from './railingEdit'
import { RailingGhost } from './RailingMeshes'
import { addPoint, clearPoints, removeLastPoint, useRailingDraft } from './railingDraft'
import { edgeSnap, railingSnap } from './railingSnap'
import { useRailingSettings } from './railingSettings'
import { edgeLit, letGo, type RailingPress } from './railingDraw'
import { edgeCandidates, nearestEdge, type EdgeCandidate, type RailingReach } from './railingEdges'
import { pastClickSlop } from '../stairs/stairDrag'
import { clickSlop, doubleTap, fromFinger, tapAllowed } from '../../core/pointer'

const noRaycast = () => null
/** what marks a place under the pointer: white, as the line round the railing there; red is for what cannot stand (SPEC v55 rule 21) */
const MARK = '#ffffff'

/** The railing a click, or letting go, would lay, as it will stand; its first point alone is a mark. */
function Ghost({ nodes, on }: { nodes: readonly Vec2[]; on: { levelId: Id; base: number } | null }) {
  const settings = useRailingSettings()
  const doc = useHouse((s) => s.doc)
  const { id: levelId, base } = useActiveLevel()
  const railing = useMemo(() => (nodes.length < 2 ? null : newRailing('ghost', on ?? standsAt(doc, nodes[0]), [...nodes], settings)), [doc, nodes, on, settings, levelId]) // eslint-disable-line react-hooks/exhaustive-deps -- standsAt reads the active level
  if (railing) return <RailingGhost railing={railing} />
  if (nodes.length !== 1) return null
  const [{ x, z }] = nodes
  return (
    <mesh position={[x, base + standsAt(doc, nodes[0]).base + settings.height, z]} raycast={noRaycast}>
      <boxGeometry args={[0.08, 0.08, 0.08]} />
      <meshBasicMaterial color={MARK} />
    </mesh>
  )
}

/** The lit edge is drawn this far above its surface, so it never flickers into it. */
const LIFT = 0.02
/** a corner is the drawn one, so points stand where the edge is, when the two heights are this near */
const SAME_HEIGHT = 0.05

const plane = new Plane(new Vector3(0, 1, 0), 0)
const spot = new Vector3()

const samePoint = (a: Vec2 | null, b: Vec2 | null) => a === b || (a !== null && b !== null && a.x === b.x && a.z === b.z)

/** The edge a click would rail, lit where it is drawn. */
function LitEdge({ edge }: { edge: Pick<EdgeCandidate, 'nodes' | 'y'> }) {
  const [rim, line] = useMemo(() => [LIFT / 2, LIFT].map((lift) => edge.nodes.map((p): [number, number, number] => [p.x, edge.y + lift, p.z])), [edge])
  return (
    <>
      <Line points={rim} color={HANDLE_RIM_COLOR} lineWidth={7} raycast={noRaycast} />
      <Line points={line} color={MARK} lineWidth={4} raycast={noRaycast} />
    </>
  )
}

/** All that a click with "All round" would lay on the floor or roof this edge is of, each part over the line it stands on; the edge alone where there is nothing. */
function LitRound({ edge }: { edge: EdgeCandidate }) {
  const settings = useRailingSettings()
  const doc = useHouse((s) => s.doc)
  const { kind, id } = edge.along
  const made = useMemo(() => {
    let count = 0
    const railings = railingsAllRound(doc, { kind, id }, settings, () => `ghost${count++}`)
    return typeof railings === 'string' ? null : railings.map((railing) => ({ railing, line: { nodes: railing.nodes, y: levelBase(doc, railing.levelId) + (railing.base ?? 0) } }))
  }, [doc, kind, id, settings])
  if (!made) return <LitEdge edge={edge} />
  return made.map(({ railing, line }) => (
    <Fragment key={railing.id}>
      <LitEdge edge={line} />
      <RailingGhost railing={railing} />
    </Fragment>
  ))
}

/** What the pointer is on: the edge that is lit, or none, and where a point would land. */
interface Aim {
  edge: EdgeCandidate | null
  at: Vec2
  /** the edge it is on, lit or at its corner */
  on: EdgeCandidate | null
}

interface Press extends RailingPress {
  /** the edge it began on, also at its corner: the piece keeps to the edges at that height */
  on: EdgeCandidate | null
  /** where it would end now */
  to: Vec2
  client: { x: number; y: number }
}

/** The house and the storey a press is made on: on another (an undo while the button is held, PageUp) it means nothing any more. */
const ground = (): { doc: HouseDoc; levelId: Id } => ({ doc: useHouse.getState().doc, levelId: currentLevel().id })

/** What is drawn: the first point of a straight piece being pulled, the edge it began on or the one lit, and the pointer's spot. */
interface Shown {
  from: Vec2 | null
  edge: EdgeCandidate | null
  cursor: Vec2 | null
}
const NOTHING: Shown = { from: null, edge: null, cursor: null }

export function RailingTool() {
  const points = useRailingDraft((s) => s.points)
  const [shown, setShown] = useState<Shown>(NOTHING)
  const { from, edge, cursor } = shown
  // A fence of Garden's is on the same tool and has no such buttons.
  const reach = useBar((s) => (s.part === 'railing' ? ((s.choice as RailingReach | null) ?? 'edge') : 'edge'))
  const active = useActiveLevel()
  const radiusAt = useSnapRadius()
  const get = useThree((s) => s.get)
  // Links go to the parts as stored, never a repeat's copy.
  const doc = useHouse((s) => s.doc)
  const candidates = useMemo(() => edgeCandidates(doc, active.id), [doc, active.id])
  const press = useRef<Press | null>(null)
  /** what the last press was made on, one that adds a point too */
  const began = useRef<ReturnType<typeof ground> | null>(null)
  const stale = () => {
    const now = ground()
    return began.current !== null && (began.current.doc !== now.doc || began.current.levelId !== now.levelId)
  }
  /** a finger has no hover: once it lifts no edge is lit until the next press */
  const lifted = useRef(false)
  // Ctrl turns object snapping off; the frame loop has no event, so it reads the last move's.
  const ctrl = useRef(false)

  /** Whether no edge takes hold of the pointer; v56 (SPEC v56 rule 11): nor with Alt held; v57: nor By corners. */
  const edgesOff = (ctrlKey: boolean) => reach === 'corners' || ctrlKey || snapsOff()

  /** The height a railing drawn from this point stands at. */
  const heightFrom = (first: Vec2) => active.base + railingBaseAt(doc, active.id, first)
  /** what is drawn stands where its first point does, and the pointer is read there */
  const drawnAt = points.length > 0 ? heightFrom(points[0]) : active.base
  const ray = (): Ray => get().raycaster.ray
  /** Where the pointer is on this height; null above the horizon. */
  const read = (y: number): Vec2 | null => {
    plane.constant = -y
    return ray().intersectPlane(plane, spot) ? { x: spot.x, z: spot.z } : null
  }
  /** A point caught as points are, on this height. */
  const snap = (point: Vec2, y: number, ctrlKey: boolean) =>
    railingSnap(point, active.id, { y, radius: radiusAt(point.x, y, point.z), ctrlKey, edges: candidates.filter((c) => c.levelId !== active.id && Math.abs(c.y - y) < SAME_HEIGHT) })
  const snapTo = (on: EdgeCandidate) => edgeSnap(on, ray(), radiusAt)
  /** The first point of a drawing: on the highest platform the pointer is on, else on the storey's floor. */
  const firstAt = (point: Vec2, ctrlKey: boolean): Vec2 => {
    const tops = Object.values(doc.floors).flatMap((f) => (f.levelId === active.id && f.height > 0 ? [f.height] : []))
    for (const top of [...new Set(tops)].sort((p, q) => q - p)) {
      const there = read(active.base + top)
      if (there && Math.abs(railingBaseAt(doc, active.id, there) - top) < 1e-6) return snap(there, active.base + top, ctrlKey)
    }
    return snap(point, active.base, ctrlKey)
  }
  /** The edge under the pointer, as the canvas last saw it (a press's own position, for a tap with no hover before it); `y`: only of those at that height. */
  const near = (y?: number): EdgeCandidate | null => {
    const { camera, pointer, size } = get()
    const project = (x: number, y: number, z: number) => {
      spot.set(x, y, z).project(camera)
      return Math.abs(spot.z) > 1 ? null : { x: ((spot.x + 1) / 2) * size.width, y: ((1 - spot.y) / 2) * size.height }
    }
    return nearestEdge(y === undefined ? candidates : candidates.filter((c) => Math.abs(c.y - y) < SAME_HEIGHT), project, { x: ((pointer.x + 1) / 2) * size.width, y: ((1 - pointer.y) / 2) * size.height })
  }
  /** A corner a point would catch, where one drawn from there stands at that height too. */
  const isCorner = (at: Vec2, on: EdgeCandidate) =>
    candidates.some(({ nodes }) => samePoint(nodes[0], at) || samePoint(nodes[nodes.length - 1], at)) &&
    Math.abs(heightFrom(at) - on.y) < SAME_HEIGHT
  const aim = (point: Vec2, ctrlKey: boolean): Aim => {
    const drawing = useRailingDraft.getState().points.length > 0
    const close = drawing || edgesOff(ctrlKey) ? null : near()
    const at = close ? snapTo(close) : drawing ? snap(read(drawnAt) ?? point, drawnAt, ctrlKey) : firstAt(point, ctrlKey)
    const lit = edgeLit(close, { drawing, ctrlKey, corner: reach !== 'round' && close !== null && isCorner(at, close) })
    // What is lit says enough: no mark of where a point would land.
    if (lit) clearSnapMark()
    return { edge: lit, at, on: close }
  }
  /**
   * Where a straight piece ends: read at the height it stands at, caught as a point is, by the edge it began on first, and on the
   * lot, off which a drag may be let go.
   */
  const endOf = (held: Press): Vec2 => {
    const y = held.edge?.y ?? heightFrom(held.from)
    const along = held.on && !edgesOff(ctrl.current) ? near(y) : null
    const there = read(y)
    return shortenToLot(doc, held.from, along ? snapTo(along) : there ? snap(there, y, ctrl.current) : held.to)
  }

  const release = () => {
    const held = press.current
    press.current = null
    const laid = held && !stale() ? letGo(held, held.to) : null
    if (laid?.lay === 'edge') {
      if (reach === 'round') addAllRound(laid.edge.along)
      else addEdgeRailing(laid.edge.along)
    }
    else if (laid?.lay === 'piece') finishRailing(laid.nodes, laid.edge ?? undefined)
    else if (laid) addPoint(laid.at)
  }
  const latest = useRef(release)
  useEffect(() => {
    latest.current = release
  })
  // On the window, so a release anywhere ends the drag, even above the horizon. A press that never moved is the click's.
  const released = useCallback((event: PointerEvent) => {
    if (event.button !== 0) return
    lifted.current = fromFinger(event)
    if (!tapAllowed(event)) press.current = null
    else if (press.current?.dragged) latest.current()
  }, [])
  // v20 rule 2: a second finger landing gives the press up.
  const cancelled = useCallback(() => void (press.current = null), [])
  useEffect(() => {
    window.addEventListener('pointerup', released)
    window.addEventListener('pointercancel', cancelled)
    return () => {
      window.removeEventListener('pointerup', released)
      window.removeEventListener('pointercancel', cancelled)
      clearPoints()
      clearSnapMark()
    }
  }, [released, cancelled])

  const pointer = useGroundPointer(drawnAt, {
    // An edge is seen from where the ground behind it is off the lot, or only sky (SPEC v55 rule 48); a press keeps hearing where it
    // goes. An edge drawn off the lot itself, a roof's overhang, is none here.
    elsewhere: (event) => {
      if (press.current) return press.current.to
      const on = points.length > 0 || edgesOff(event.nativeEvent.ctrlKey) ? null : near()
      return on?.nodes.every((p) => onLot(doc, p)) ? on.nodes[0] : null
    },
    onDown: (point, event) => {
      lifted.current = false
      began.current = ground()
      ctrl.current = event.nativeEvent.ctrlKey
      if (!tapAllowed(event) || useRailingDraft.getState().points.length > 0) return
      const { at, edge: lit, on } = aim(point, ctrl.current)
      press.current = { from: at, to: at, edge: lit, on, dragged: false, client: { x: event.clientX, y: event.clientY } }
    },
    onMove: (_point, event) => {
      ctrl.current = event.nativeEvent.ctrlKey
      if (!fromFinger(event)) lifted.current = false
      const held = press.current
      if (!held) return
      // The button is no longer down, so the release went unseen: give the press up.
      if (!(event.buttons & 1) || stale()) return void (press.current = null)
      held.dragged ||= pastClickSlop(held.client, event)
      if (held.dragged) held.to = endOf(held)
    },
    onClick: (point, event) => {
      // v20 rule 2: a touch a second finger joined was the camera's.
      if (event.delta > clickSlop() || !tapAllowed(event) || stale()) return void (press.current = null)
      ctrl.current = event.nativeEvent.ctrlKey
      // The second press of a double-click finishes, at the point the first one set, and does nothing after a click on an edge.
      // A finger finishes on its double-tap alone (v20 rule 1): its count says nothing of how far apart the two taps were.
      if (fromFinger(event) ? doubleTap(event) : event.nativeEvent.detail >= 2) {
        press.current = null
        finishRailing(useRailingDraft.getState().points)
        return
      }
      if (useRailingDraft.getState().points.length > 0) addPoint(snap(read(drawnAt) ?? point, drawnAt, ctrl.current))
      else release()
    },
  })

  // A typed length places the next point from the last one, towards the cursor (SPEC v14 rule 11).
  useTypedSize(points.length > 0)
  const placeSized = (length: number) => {
    const last = points[points.length - 1]
    addPoint(shortenToLot(useHouse.getState().doc, last, pointAlong(last, cursor ?? last, length)))
    clearTypedSize()
  }

  useToolKey('Enter', () => {
    const size = currentTypedSize()
    if (size && points.length > 0) {
      placeSized(size.a)
      return true
    }
    if (points.length === 0) return false
    finishRailing(useRailingDraft.getState().points)
    return true
  })
  useToolKey('Escape', () => {
    if (press.current) {
      press.current = null
      return true
    }
    if (sizeKey('Escape')) return true
    if (points.length === 0) return false
    clearPoints()
    return true
  })
  useOtherInHand(() => {
    press.current = null
    clearPoints()
  })
  useToolKey('Backspace', () => {
    if (sizeKey('Backspace')) return true
    if (points.length === 0) return false
    removeLastPoint()
    return true
  })

  // Read per frame: moves stop at the HUD and off the lot, and what is shown must go when the pointer does. The pointer's point does
  // (GroundCatcher), which over the sky says more than useUI.pointerWorld.
  useFrame(() => {
    if (stale()) press.current = null
    const held = press.current
    const point = pointer.current
    let next = NOTHING
    if (held) next = held.dragged ? { from: held.from, edge: held.edge, cursor: held.to } : { from: null, edge: held.edge, cursor: held.from }
    else if (point) {
      const { edge: lit, at } = aim(point, ctrl.current)
      next = { from: null, edge: lifted.current ? null : lit, cursor: at }
    }
    // The candidates are made once per doc, so the same edge is the same object until the doc changes (an undo moving it).
    setShown((last) => (last.edge === next.edge && samePoint(last.from, next.from) && samePoint(last.cursor, next.cursor) ? last : next))
  })

  // An edge that has its railing lights up, for a click to say so, with no second one on it.
  const along = !from && edge ? edge : null
  const nodes = useMemo(() => {
    if (along) return reach === 'round' || edgeTaken(doc, along.along) ? [] : along.nodes
    const set = from ? [from] : points
    // On the last point the pointer adds nothing yet.
    return cursor && set.length > 0 && !samePoint(cursor, set[set.length - 1]) ? [...set, cursor] : set
  }, [doc, along, reach, from, points, cursor])
  // The typed length shows where the next point would go: at the cursor, else at the last point.
  const tip = cursor ?? points.at(-1) ?? null
  return (
    <>
      {along ? reach === 'round' ? <LitRound edge={along} /> : <LitEdge edge={along} /> : null}
      <Ghost nodes={nodes} on={edge} />
      {tip ? <SizeBox at={tip} y={drawnAt} /> : null}
    </>
  )
}
