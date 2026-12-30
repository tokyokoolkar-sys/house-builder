// The roof tool (SPEC v57 rule 11): a click over the house roofs all the rooms that belong together there, or the one room, or a drawn floor
// no room holds: what it takes is lit first, as the roof itself. Beside them, with Ctrl held or By corners a click sets a corner at the roof's
// base height, closed on the first or with Enter; a drag is a rectangle, wherever it begins.
import { Line } from '../../scene/lines/Line'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import { COLOR_INVALID, COLOR_POP } from '../../core/constants'
import { currentLevel, useActiveLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import { SideLengths } from '../sizes/SideLengths'
import { SizeBox } from '../sizes/SizeBox'
import { clearTypedSize, currentTypedSize, sizeKey, useTypedSize } from '../sizes/sizeStore'
import { pointAlong, shortenToLot } from '../sizes/typedSize'
import type { HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { clearSnapMark, useClosingReach, useSnapRadius } from '../snapping'
import { useBar } from '../bar/barState'
import { useOtherInHand } from '../bar/otherInHand'
import { sayCapOnce } from '../catalog/capSaid'
import { finishesThatFit } from '../catalog/catalogRules'
import { rectangle, useRectDrag } from '../floors/rectDrag'
import { addNode, closesShape, closingError, CONE_MESSAGE, onFirstNode, sameSpot, snapInHouse, straight } from './draft'
import { classOf, newRoof, type NewRoofChoices } from './room'
import { commitLinked } from './roomRoofs'
import { smoothPath } from './smoothPoints'
import { useRoofDraft } from './roofDraft'
import { HeldRoof, RefusedRoof } from './HeldRoof'
import { roofLine } from './roofGeometry'
import { roofPlaces, roofTake, roofTakeAt, type RoofReach } from './roofReach'
import { toolChoices, useToolChoices } from './toolChoices'
import { clickSlop, tapAllowed } from '../../core/pointer'

const NODE_RADIUS = 0.11
const GUIDE_COLOR = '#5c4d3e'
const noRaycast = () => null

/** v46 (SPEC v46 rule 16): the roof tool draws every point Smooth: chosen, and only while its style is flat. */
const drawsSmooth = (): boolean => useUI.getState().roofDrawSmooth && toolChoices().style === 'flat'

/** A new roof from the tool, its points Smooth when `smooth`. */
function drafted(id: string, outline: { nodes: readonly Vec2[]; bulges: readonly number[] }, choices: NewRoofChoices, smooth: boolean): RoofShape {
  const roof = newRoof(id, outline, choices)
  return smooth ? { ...roof, smooth: roof.nodes.map(() => true) } : roof
}

/** The roof a click would make, as the commit will leave it, with a line round it. */
export function Lit({ roof, top, doc }: { roof: RoofShape; top: number; doc: HouseDoc }) {
  const line = useMemo(() => roofLine(roof, top + roof.baseOffset), [roof, top])
  return (
    <>
      <HeldRoof roof={roof} top={top} house={doc} />
      <Line points={line} color={COLOR_POP} lineWidth={2} raycast={noRaycast} />
    </>
  )
}

/** Adds the roof as one commit, or says why it cannot. Returns whether it was added. */
function addRoof(label: string, outline: { nodes: readonly Vec2[]; bulges: readonly number[] }, smooth = false): boolean {
  const choices = fitting(useHouse.getState().doc, toolChoices())
  const roof = drafted(crypto.randomUUID(), outline, choices, smooth)
  const problem = closingError(roof.nodes, roof.style, roof.bulges, roof.smooth)
  if (problem) {
    useUI.getState().toast(problem)
    return false
  }
  useHouse.getState().commit(label, (house) => {
    house.roofs[roof.id] = roof
  })
  if (cameWithout([roof])) sayCapOnce()
  return true
}

/** Closes the drafted outline into a roof. */
function closeDraft(): void {
  const { nodes, setNodes } = useRoofDraft.getState()
  clearSnapMark()
  if (addRoof('Add roof', { nodes, bulges: straight(nodes) }, drawsSmooth())) setNodes([])
}

/**
 * The choices with the finishes a new roof can have: a texture the house has no room for is left out. The same ones where all fit. Those of
 * flat and of pitched roofs together, its own first: one click may make both, for where its style does not fit a roof is flat.
 */
function fitting(doc: HouseDoc, choices: NewRoofChoices): NewRoofChoices {
  const own = classOf(choices.style)
  const worn = ([own, own === 'flat' ? 'pitched' : 'flat'] as const).flatMap((sort) => {
    const finishes = choices.finishes?.[sort]
    return finishes ? [{ sort, ...finishes }] : []
  })
  const wanted = Object.fromEntries(worn.flatMap(({ sort, slopes, ends }) => [[`${sort} slopes`, slopes], [`${sort} ends`, ends]]))
  const fits = finishesThatFit(doc, wanted)
  if (Object.keys(wanted).every((part) => fits[part] === wanted[part])) return choices
  return { ...choices, finishes: Object.fromEntries(worn.map(({ sort }) => [sort, { slopes: fits[`${sort} slopes`], ends: fits[`${sort} ends`] }])) }
}

/** Whether one of these was to have a texture that the house has no room for. */
function cameWithout(roofs: readonly RoofShape[]): boolean {
  const { finishes } = toolChoices()
  return roofs.some((roof) => (['slopes', 'ends'] as const).some((part) => finishes?.[classOf(roof.style)]?.[part].texture && !roof[part].texture))
}

/** Mounted only while the roof tool is active, so a tool change drops the draft. */
export function RoofTool() {
  const nodes = useRoofDraft((s) => s.nodes)
  const cursor = useRoofDraft((s) => s.cursor)
  const doc = useHouse((s) => s.doc)
  const wanted = useToolChoices()
  const choices = useMemo(() => fitting(doc, wanted), [doc, wanted])
  const smooth = useUI((s) => s.roofDrawSmooth) && choices.style === 'flat'
  const active = useActiveLevel()
  const top = active.base + active.height
  const height = top + choices.baseOffset
  const radiusAt = useSnapRadius()
  const reachAt = useClosingReach()
  // The point the pointer lands on, snapped to objects first (SPEC v11 rule 1), on the plane the roof's base is on.
  const snapAt = (point: Vec2, event: { nativeEvent: { ctrlKey: boolean } }): Vec2 =>
    snapInHouse(point, useHouse.getState().doc, currentLevel().id, {
      radius: radiusAt(point.x, height, point.z),
      ctrlKey: event.nativeEvent.ctrlKey,
      y: height,
    })

  const { id: levelId } = active
  const reach = useBar((s) => (s.part === 'roof' ? ((s.choice as RoofReach | null) ?? 'corners') : 'corners'))
  const places = useMemo(() => roofPlaces(doc, levelId), [doc, levelId])
  // Rooms are picked on the plane of the storey's top, whatever the roof's own height over it (inside their walls' tops);
  // v42 (R7): a floor on its own plane, the storey's floor, where it is seen (a balcony has no walls to show its top).
  const atTop = useGroundPointer(top)
  const onFloor = useGroundPointer(active.base)
  // Ctrl draws by corners; the frame loop has no event, so it reads the last move's.
  const ctrl = useRef(false)
  const takeAt = () => (useRoofDraft.getState().nodes.length > 0 || ctrl.current ? null : roofTakeAt(places, atTop.current, onFloor.current, reach))
  /** What a click would take, by its name; null: it sets a corner. */
  const [lit, setLit] = useState<string | null>(null)
  /** whether the click before this one took something: the second of a double-click is then no corner */
  const took = useRef(false)
  // A rectangle is one, also when the corners that are clicked are round.
  const rect = useRectDrag((corners) => {
    clearSnapMark()
    if (!sameSpot(corners[0], corners[2])) addRoof('Add roof', { nodes: corners, bulges: straight(corners) })
  })

  // A typed size places the next corner from the last, towards the cursor (SPEC v14 rule 11).
  useTypedSize(nodes.length > 0)
  const placeSized = (length: number) => {
    const draft = useRoofDraft.getState()
    const last = draft.nodes[draft.nodes.length - 1]
    const at = shortenToLot(useHouse.getState().doc, last, pointAlong(last, draft.cursor ?? last, length))
    const reach = reachAt(draft.nodes[0], height)
    if (closesShape(draft.nodes, at, reach)) closeDraft()
    else if (!onFirstNode(draft.nodes, at, reach)) draft.setNodes(addNode(draft.nodes, at))
    clearTypedSize()
  }

  const onPlane = useGroundPointer(height, {
    onDown: (point, event) => {
      if (useRoofDraft.getState().nodes.length === 0) rect.down(snapAt(point, event), event)
    },
    onMove: (point, event) => {
      ctrl.current = event.nativeEvent.ctrlKey
      if (event.buttons & 1) rect.move(snapAt(point, event), event)
      // Only a change of snapped spot is worth a render; the pointer moves far more often than that.
      const { cursor: current, setCursor } = useRoofDraft.getState()
      if (takeAt()) {
        if (current) setCursor(null)
        return clearSnapMark()
      }
      const next = snapAt(point, event)
      if (!current || !sameSpot(current, next)) setCursor(next)
    },
    onClick: (point, event) => {
      // v20 rule 2: a touch a second finger joined was the camera's.
      if (event.delta > clickSlop() || !tapAllowed(event)) return
      ctrl.current = event.nativeEvent.ctrlKey
      const name = takeAt()
      if (name) {
        took.current = true
        const now = useHouse.getState().doc
        // A second click before the next picture finds the first one's roof there.
        const taken = roofTake(now, now === doc ? places : roofPlaces(now, levelId), name, fitting(now, toolChoices()))
        if (taken && 'refused' in taken) useUI.getState().toast(taken.refused)
        else if (taken) {
          commitLinked(taken.label, taken.made)
          if (cameWithout(taken.made.roofs)) sayCapOnce()
        }
        return
      }
      const second = took.current && event.nativeEvent.detail >= 2
      took.current = false
      if (second) return
      // No outline that is drawn point by point is round.
      if (toolChoices().style === 'cone') return useUI.getState().toast(CONE_MESSAGE)
      const draft = useRoofDraft.getState()
      // Judged after snapping, so a click near the first node closes it the way the grid would place it.
      const snapped = snapAt(point, event)
      const reach = reachAt(draft.nodes[0], height)
      if (closesShape(draft.nodes, snapped, reach)) return closeDraft()
      if (onFirstNode(draft.nodes, snapped, reach)) return
      draft.setNodes(addNode(draft.nodes, snapped))
    },
  })

  // Read per frame rather than from a move handler: moves stop at the HUD and off the lot,
  // and a handler would leave the rooms lit after the pointer had gone.
  useFrame(() => {
    const inCanvas = useUI.getState().pointerWorld !== null && onPlane.current !== null
    setLit(inCanvas ? takeAt() : null)
  })
  // Worked out again only when what is under the pointer, the house or the choices change.
  const take = useMemo(() => (lit && !rect.corners ? roofTake(doc, places, lit, choices) : null), [lit, rect.corners, doc, places, choices])

  useToolKey('R', () => {
    useUI.getState().toggleRoofRidge()
    return true
  })
  useToolKey('Escape', () => {
    if (rect.drop() || sizeKey('Escape')) return true
    const { nodes: current, setNodes } = useRoofDraft.getState()
    if (current.length === 0) return false
    setNodes([])
    clearSnapMark()
    return true
  })
  useOtherInHand(() => {
    rect.drop()
    useRoofDraft.getState().setNodes([])
    clearSnapMark()
  })
  useToolKey('Enter', () => {
    const draft = useRoofDraft.getState()
    const size = currentTypedSize()
    if (size && draft.nodes.length > 0) {
      placeSized(size.a)
      return true
    }
    if (draft.nodes.length < 3) return false
    closeDraft()
    return true
  })
  useToolKey('Backspace', () => {
    if (sizeKey('Backspace')) return true
    const { nodes: current, setNodes } = useRoofDraft.getState()
    if (current.length === 0) return false
    setNodes(current.slice(0, -1))
    return true
  })

  useEffect(
    () => () => {
      useRoofDraft.getState().setNodes([])
      useRoofDraft.getState().setCursor(null)
      clearSnapMark()
    },
    [],
  )

  const pulled = useMemo(() => rect.corners && rectangle(...rect.corners), [rect.corners])
  const preview = useMemo(() => {
    const drawn = pulled ?? nodes
    return drawn.length >= 3 && !(pulled && (pulled[0].x === pulled[2].x || pulled[0].z === pulled[2].z)) ? drafted('preview', { nodes: drawn, bulges: straight(drawn) }, choices, smooth && !pulled) : null
  }, [nodes, pulled, choices, smooth])
  // Closing now would be invalid: everything turns red, as the floor tool does.
  const invalid = preview !== null && closingError(preview.nodes, preview.style, preview.bulges, preview.smooth) !== null
  const colour = invalid ? COLOR_INVALID : COLOR_POP

  // The rubber band runs from the last node to the cursor; guides drop from each point to the ground.
  // Line points are memoised: drei rebuilds a line's geometry whenever its points array changes.
  const points = useMemo(() => (pulled ? [...pulled, pulled[0]] : cursor && !lit ? [...nodes, cursor] : nodes), [nodes, cursor, pulled, lit])
  // v46: drawn Smooth, the line is the curve the roof will have, its closing edge left out.
  const path = useMemo(() => (smooth && !pulled ? smoothPath(points, false) : points).map((p): [number, number, number] => [p.x, height, p.z]), [points, height, smooth, pulled])
  const guides = useMemo(
    () => points.map((p): [number, number, number][] => [[p.x, 0, p.z], [p.x, height, p.z]]),
    [points, height],
  )
  // The typed size shows at the cursor, else at the last corner; each side has its length (SPEC v14 rule 11).
  const tip = cursor ?? nodes.at(-1) ?? null
  return (
    <group>
      {take && 'made' in take ? take.made.roofs.map((roof) => <Lit key={roof.id} roof={roof} top={top} doc={doc} />) : null}
      {take && 'refused' in take ? <RefusedRoof outline={take.outline} y={height} /> : null}
      <SideLengths points={pulled ? points.slice(0, 3) : points} y={height} />
      {tip ? <SizeBox at={tip} y={height} /> : null}
      {preview && invalid ? <RefusedRoof outline={preview} y={height} /> : preview ? <HeldRoof roof={preview} top={top} house={doc} /> : null}
      {path.length > 1 ? <Line points={path} color={colour} lineWidth={2} raycast={noRaycast} /> : null}
      {guides.map((guide, i) => (
        <Line key={i} points={guide} color={GUIDE_COLOR} lineWidth={1} transparent opacity={0.35} raycast={noRaycast} />
      ))}
      {nodes.map((p, i) => (
        <mesh key={i} position={[p.x, height, p.z]} renderOrder={1} raycast={noRaycast}>
          <sphereGeometry args={[NODE_RADIUS, 16, 12]} />
          <meshBasicMaterial color={colour} depthTest={false} />
        </mesh>
      ))}
      {cursor && !lit && !pulled ? (
        <mesh position={[cursor.x, height, cursor.z]} renderOrder={1} raycast={noRaycast}>
          <sphereGeometry args={[NODE_RADIUS, 16, 12]} />
          <meshBasicMaterial color={colour} depthTest={false} transparent opacity={0.6} />
        </mesh>
      ) : null}
    </group>
  )
}
