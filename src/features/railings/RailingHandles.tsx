// The selected railing's handles (SPEC v15 rule 8): a dot on each point, which moves that point and snaps as the tool
// does; a dot at the middle of each run, which moves the whole railing. The drag previews while held and commits once on
// release. Handles sit at the railing's top, so the drag plane is level with them. v55 (SPEC v55 rule 47): and an arrow for its
// height, over the middle of its longest run.
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Mesh, Plane, Vector3, type Camera, type Group, type Intersection, type Raycaster } from 'three'
import { RAILING_MIN } from '../../core/constants'
import { useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Railing, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { ArrowHandle } from '../../scene/ArrowHandle'
import { HandleNumber } from '../../scene/HandleNumber'
import { shownPlace } from '../../scene/shownPlace'
import { commonReach, tidied, useWaits } from '../../scene/handled'
import { sizeText } from '../../scene/typedSize'
import { METRE_STEPS } from '../../scene/arrowMath'
import { handleColor, HANDLE_RIM_SCALE, pixelsPerMetre } from '../../scene/handleLook'
import { HandleRim } from '../../scene/HandleRim'
import { clearSnapMark, eventSnapRadius } from '../snapping'
import { commitRailingEdit, moveWhole, movePoint, useRailingEditDraft } from './railingDrag'
import { setRailingHeight } from './railingEdit'
import { railingMax } from './railingKinds'
import { railingSnap } from './railingSnap'
import { clickSlop, touchScale, useTouchScale } from '../../core/pointer'

/** from far away a handle grows, to stay this many pixels across */
const HANDLE_MIN_PX = 16
/** v57: how far a dot reaches with its rim, for the numbers to keep clear of */
const DOT_REACH_PX = 12
const UP = { x: 0, y: 1, z: 0 }
const NODE_RADIUS = 0.07
const RUN_RADIUS = 0.05
/** how far the height's arrow starts over its ball, on screen, seen from the side */
const ARROW_CLEAR_PX = 10
/** caught by an area 44 pixels across (SPEC v55 rule 32), in the arrow's own units */
const ARROW_CATCH = 1.1
/** seen from within 30 degrees of straight above, the arrow lies on its ball, and there is hardly a way up to pull it */
const ARROW_SEEN_MIN = 0.5

const level = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()
const centre = new Vector3()
const seen = new Vector3()

/** Handles are drawn over the railing, so they are picked before it. */
function raycastFirst(this: Mesh, raycaster: Raycaster, intersects: Intersection[]): void {
  const own: Intersection[] = []
  Mesh.prototype.raycast.call(this, raycaster, own)
  if (!own.length) return
  const miss = raycaster.ray.distanceToPoint(this.getWorldPosition(centre))
  intersects.push({ ...own[0], distance: miss / 1000 })
}

interface Session {
  end: (commit: boolean) => void
  from: { x: number; y: number }
  moved: boolean
  /** where the press landed on the drag plane */
  press: Vec2
}

/** The railing a drag makes, from the point under the pointer, the railing as the drag began and where it was pressed. */
type Drag = (point: Vec2, event: ThreeEvent<PointerEvent>, from: Railing, press: Vec2) => Railing

interface HandleProps {
  railing: Railing
  name: string
  at: Vector3
  radius: number
  label: string
  drag: Drag
}

function RailingHandle({ railing, name, at, radius, label, drag }: HandleProps) {
  const mesh = useRef<Mesh>(null)
  const session = useRef<Session | null>(null)
  const [hovered, setHovered] = useState(false)
  const handle = `${railing.id}/${name}`
  const held = useRailingEditDraft((s) => s.edit?.handle === handle)

  // The scale is the mesh's own, so what can be picked grows with what is drawn.
  useFrame(({ camera, size }) => {
    const node = mesh.current
    if (!node) return
    const depth = -seen.copy(node.position).applyMatrix4(camera.matrixWorldInverse).z
    const metre = pixelsPerMetre(camera, size.height, depth)
    node.scale.setScalar(Math.max(1, HANDLE_MIN_PX * touchScale() / 2 / radius / metre))
  })

  // Unmounting (deselect, tool switch) abandons a drag.
  useEffect(() => () => session.current?.end(false), [])

  const onPointerDown = (event: ThreeEvent<PointerEvent>) => {
    if (event.button !== 0) return
    event.stopPropagation()
    session.current?.end(false)
    const target = event.target as Element
    target.setPointerCapture(event.pointerId)
    const pressedOn = useHouse.getState().doc
    level.constant = -at.y
    const press = event.ray.intersectPlane(level, hit) ? { x: hit.x, z: hit.z } : { x: at.x, z: at.z }

    const end = (commit: boolean) => {
      if (!session.current) return
      session.current = null
      window.removeEventListener('pointerup', released)
      window.removeEventListener('pointercancel', cancelled)
      target.releasePointerCapture(event.pointerId)
      clearSnapMark()
      const { edit, setEdit } = useRailingEditDraft.getState()
      if (edit?.handle !== handle) return
      setEdit(null)
      if (commit) commitRailingEdit(label, pressedOn, edit.railing)
    }
    // On the window, so a release anywhere ends the drag.
    const released = (up: PointerEvent) => {
      if (up.button === 0) end(true)
    }
    const cancelled = () => end(false)
    window.addEventListener('pointerup', released)
    window.addEventListener('pointercancel', cancelled)
    session.current = { end, from: { x: event.clientX, y: event.clientY }, moved: false, press }
    useRailingEditDraft.getState().setEdit({ from: railing, railing, handle })
  }

  const onPointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    const active = session.current
    if (!active) return
    // The button is no longer down, so the release went unseen: abandon, commit nothing.
    if (!(event.buttons & 1)) return active.end(false)
    active.moved ||= Math.hypot(event.clientX - active.from.x, event.clientY - active.from.y) > clickSlop()
    const { edit, setEdit } = useRailingEditDraft.getState()
    if (!active.moved || edit?.handle !== handle) return
    if (!event.ray.intersectPlane(level, hit)) return
    const next = drag({ x: hit.x, z: hit.z }, event, edit.from, active.press)
    if (JSON.stringify(next) !== JSON.stringify(edit.railing)) setEdit({ ...edit, railing: next })
  }

  return (
    <mesh
      ref={mesh}
      name={`railing-handle:${name}`}
      position={[at.x, at.y, at.z]}
      renderOrder={10}
      raycast={raycastFirst}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerOver={(event) => {
        event.stopPropagation()
        setHovered(true)
      }}
      onPointerOut={() => setHovered(false)}
      onClick={(event) => event.stopPropagation()}
    >
      <sphereGeometry args={[radius, 16, 12]} />
      <meshBasicMaterial color={handleColor(hovered || held)} transparent depthTest={false} depthWrite={false} />
      <HandleRim shape="sphere" radius={radius} renderOrder={10} />
      <HandleNumber name={`railing-${name}`} word={label} at={() => shownPlace(mesh.current)} out={UP} value={() => null} reachPx={DOT_REACH_PX} />
    </mesh>
  )
}

const middleOf = (a: Vec2, b: Vec2): Vec2 => ({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 })

/** The middle of a railing's longest run; the first of equals. */
function longestMiddle(nodes: readonly Vec2[]): Vec2 {
  let [middle, longest] = [nodes[0], -1]
  nodes.slice(1).forEach((b, i) => {
    const length = Math.hypot(b.x - nodes[i].x, b.z - nodes[i].z)
    // Runs of a round railing are equal but for rounding.
    if (length > longest + 1e-6) [middle, longest] = [middleOf(nodes[i], b), length]
  })
  return middle
}

/** How much of an upright line's length shows from the camera: 1 from the side, 0 from straight above. */
function uprightSeen(camera: Camera, at: Vector3): number {
  if ('isOrthographicCamera' in camera) camera.getWorldDirection(seen)
  else seen.copy(at).sub(camera.position).normalize()
  return Math.hypot(seen.x, seen.z)
}

/** The arrow for its height, clear of the ball below it from near, where that has a size, and from afar, where it has its pixels. */
function HeightArrow({ railings, nodes, top }: { railings: readonly Railing[]; nodes: readonly Vec2[]; top: number }) {
  const railing = railings[railings.length - 1]
  const middle = longestMiddle(nodes)
  const at = new Vector3(middle.x, top + RUN_RADIUS * HANDLE_RIM_SCALE, middle.z)
  const scale = useTouchScale()
  const group = useRef<Group>(null)
  // Left out from above, as in Plan. One being pulled stays.
  useFrame(({ camera }) => {
    if (group.current) group.current.visible = useRailingEditDraft.getState().edit?.handle === heightOf(railing) || uprightSeen(camera, at) >= ARROW_SEEN_MIN
  })
  // v57 (SPEC v57 rule 26): by as much for each, from its own height; a typed one is given to each.
  const several = railings.length > 1
  const ids = railings.map(({ id }) => id)
  const preview = (height: number) => {
    const drawn = railings.map((one) => ({ ...one, height: tidied(one.height + height - railing.height) }))
    useRailingEditDraft.getState().setEdit({ from: railing, railing: drawn[drawn.length - 1], also: drawn.slice(0, -1), handle: heightOf(railing) })
  }
  const end = (height: number | null) => {
    const { edit, setEdit } = useRailingEditDraft.getState()
    if (edit?.handle === heightOf(railing)) setEdit(null)
    if (height !== null) setRailingHeight(ids, (own) => tidied(own + height - railing.height))
  }
  return (
    <group ref={group}>
      <ArrowHandle
        name="railing-height"
        catchSize={ARROW_CATCH}
        at={at}
        direction={{ x: 0, y: 1, z: 0 }}
        gapPx={(HANDLE_MIN_PX / 2) * scale * HANDLE_RIM_SCALE + ARROW_CLEAR_PX}
        value={railing.height}
        rule={{ ...commonReach(railings.map(({ height: value, kind }) => ({ value, min: RAILING_MIN, max: railingMax(kind) }))), ...METRE_STEPS }}
        format={sizeText}
        number={{
          word: 'Height',
          rule: { min: RAILING_MIN, max: railingMax(railing.kind), step: METRE_STEPS.fineStep },
          ...(several ? { several, onType: (height) => setRailingHeight(ids, height) } : {}),
        }}
        onDrag={preview}
        onEnd={end}
        label="Change railing height"
      />
    </group>
  )
}

const heightOf = ({ id }: Railing) => `${id}/height`

/** The handles of one stored railing: its points and the middle of each run, at the railing's top. v57: of several the last one's height alone. */
function RailingHandlesOf({ railings }: { railings: readonly Railing[] }) {
  const railing = railings[railings.length - 1]
  const alone = railings.length === 1
  const place = useLevelPlace(railing.levelId)
  // All of them go up and down with the height being pulled.
  const height = useRailingEditDraft((s) => (s.edit?.handle === heightOf(railing) ? s.edit.railing.height : railing.height))
  const top = place.base + (railing.base ?? 0) + height
  // And along with the railing as a drag of a dot has it.
  const nodes = useRailingEditDraft((s) => (s.edit?.railing.id === railing.id ? s.edit.railing.nodes : railing.nodes))
  const nodeDrag =
    (index: number): Drag =>
    (point, event, from) =>
      movePoint(
        from,
        index,
        railingSnap(point, from.levelId, {
          y: top,
          radius: eventSnapRadius(event, point, top),
          ctrlKey: event.nativeEvent.ctrlKey,
          exclude: new Set([from.id]),
        }),
      )
  const wholeDrag: Drag = (point, _event, from, press) => moveWhole(from, point.x - press.x, point.z - press.z)
  return (
    <group>
      {alone && nodes.map((p, i) => (
        <RailingHandle key={`node${i}`} railing={railing} name={`node:${i}`} at={new Vector3(p.x, top, p.z)} radius={NODE_RADIUS} label="Move railing point" drag={nodeDrag(i)} />
      ))}
      {alone && nodes.slice(1).map((b, i) => {
        const middle = middleOf(nodes[i], b)
        return <RailingHandle key={`run${i}`} railing={railing} name={`run:${i}`} at={new Vector3(middle.x, top, middle.z)} radius={RUN_RADIUS} label="Move railing" drag={wholeDrag} />
      })}
      <HeightArrow railings={railings} nodes={nodes} top={top} />
    </group>
  )
}

/** Shown under the select tool, for the selected railings that are stored (a repeat's copy has no handles of its own, nor a follower's part). */
export function RailingHandles() {
  const selected = useUI((s) => s.selected)
  const tool = useUI((s) => s.tool)
  const waits = useWaits()
  const stored = useHouse((s) => s.doc.railings)
  const railings = useMemo(() => (selected.every(({ kind }) => kind === 'railing') ? selected.flatMap(({ id }) => stored[id] ?? []) : []), [selected, stored])
  // v48 (SPEC v48 rule 6): a following screen has no handles of its own.
  if (tool !== 'select' || waits || railings.length === 0 || railings.some(({ follower }) => follower !== undefined)) return null
  return <RailingHandlesOf key={railings[railings.length - 1].id} railings={railings} />
}
