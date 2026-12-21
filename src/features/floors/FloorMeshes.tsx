// Floors the user made: meshes, and while one is selected its outline and, in edit mode, its node handles.
import type { ThreeElements, ThreeEvent } from '@react-three/fiber'
import { Line } from '../../scene/lines/Line'
import { GLOW_OPACITY, useSourceGlow } from '../follow/useSourceGlow'
import { memo, useEffect, useMemo } from 'react'
import { BufferGeometry, Mesh, Vector3, type Intersection, type Raycaster } from 'three'
import { useShallow } from 'zustand/react/shallow'
import { GROUND_LEVEL_ID, HANDLE_COLOR } from '../../core/constants'
import { useLevelPlace } from '../../core/levels'
import { useHouse } from '../../core/store'
import { useView } from '../../core/view'
import type { FloorShape, HoveredNode, Vec2 } from '../../core/types'
import { useEditing, useUI } from '../../core/ui'
import { handleColor } from '../../scene/handleLook'
import { HandleRim } from '../../scene/HandleRim'
import { SmoothRing } from '../../scene/SmoothRing'
import { useLevelRuns } from '../finishes/levelRuns'
import { uprightFaceUVs } from '../finishes/uv'
import { useCutPlatform, useCutSheet } from '../shapes/cut/targets'
import { wallMaterial } from '../walls/materials'
import { useRooms } from '../walls/useRooms'
import { roundnessOf } from './roundness'
import { endLatch, useBlendDrag } from './blendDrag'
import { drawnFloorTop, useFloorCuts, useFloorWallBodies, useFlushedOutline, useFloorGeometry, useHoledTop, usePatchSlabs, useStairHoles } from './floorGeometry'
import { floorMaterial, GLASS_RENDER_ORDER, isGlassFloor, previewMaterial } from './materials'
import { pitRim, platformTop, usePitSides, usePlatformSides } from './platformGeometry'
import { SlabMesh } from './SlabMesh'
import { straightEdges } from './flush'
import { useNodeDrag, type NodeHandlers } from './useNodeDrag'
import { BendHandle } from './EdgeBendHandle'
import { useEdgeBend } from './useEdgeBend'
import { floorBulges, floorOutline, isCurvedFloor } from './floorOutline'
import { edgeOf } from '../roofs/outline'
import { arcLength, pointAt } from '../walls/arc'
import { WaterSurface } from './WaterSurface'
import { waterLevel } from './water'
import { pickData } from '../../core/pick'
import { useIsHidden } from '../../core/visibility'
import { clickSlop, doubleTap, fromFinger, tappedNode } from '../../core/pointer'
import { useSmoothSwitch } from './useSmoothSwitch'
import { EdgePlus } from '../../scene/placing/EdgePlus'

const HANDLE_RADIUS = 0.16

const handleCentre = new Vector3()

/**
 * v46: handles are drawn over everything, so they are picked before everything (as a roof's, a wall's and an
 * opening's are), and before the + along the edge; among themselves, the one whose centre the pointer is closest to.
 */
function raycastFirst(this: Mesh, raycaster: Raycaster, intersects: Intersection[]): void {
  const own: Intersection[] = []
  Mesh.prototype.raycast.call(this, raycaster, own)
  if (!own.length) return
  const miss = raycaster.ray.distanceToPoint(this.getWorldPosition(handleCentre))
  intersects.push({ ...own[0], distance: miss / 1000 })
}
const HANDLE_HOVER_SCALE = 1.35
/** handles and the outline sit this far above the floor's top */
const HANDLE_LIFT = 0.02
const OUTLINE_LIFT = 0.015
/** lifts the drag preview a hair above the floor it covers */
const PREVIEW_LIFT = 0.003
const noRaycast = () => null

/** The pointer handlers a floor's top and sides share: selection under the select tool, and picking. */
type Surface = Pick<ThreeElements['mesh'], 'onClick' | 'raycast'>

const isHovering = (hovered: HoveredNode | null, floorId: string, index: number) =>
  hovered?.kind === 'floor' && hovered.id === floorId && hovered.index === index

interface HandleProps {
  floorId: string
  index: number
  at: Vec2
  /** the height the handle sits at: the top of the floor */
  y: number
  /** this node is being dragged */
  held: boolean
  /** v46: a Smooth point, which wears a ring (SPEC v46 rule 11) */
  smooth: boolean
  handlers: NodeHandlers
}

function Handle({ floorId, index, at, y, held, smooth, handlers }: HandleProps) {
  // v20 rule 5: the node a finger picked is drawn as hovered.
  const hovered = useUI((s) => isHovering(s.hoveredNode ?? s.pickedNode, floorId, index))
  // v46 (SPEC v46 rule 10): a double-click switches it Smooth or Sharp.
  const switcher = useSmoothSwitch('floor', floorId, index)

  // Unmounting (selection moved on, or a point was deleted) must not leave a stale hover (or pick) behind.
  useEffect(
    () => () => {
      const { hoveredNode, setHoveredNode, pickedNode, setPickedNode } = useUI.getState()
      if (isHovering(hoveredNode, floorId, index)) setHoveredNode(null)
      if (isHovering(pickedNode, floorId, index)) setPickedNode(null)
    },
    [floorId, index],
  )

  return (
    <mesh
      position={[at.x, y, at.z]}
      rotation-x={-Math.PI / 2}
      scale={hovered ? HANDLE_HOVER_SCALE : 1}
      renderOrder={10}
      raycast={raycastFirst}
      onPointerDown={(event) => {
        if (event.button === 0) switcher.press()
        handlers.onPointerDown(event)
      }}
      onPointerMove={handlers.onPointerMove}
      onPointerOver={(event) => {
        event.stopPropagation()
        useUI.getState().setHoveredNode({ kind: 'floor', id: floorId, index })
      }}
      onPointerOut={(event) => {
        event.stopPropagation()
        const { hoveredNode, setHoveredNode } = useUI.getState()
        if (isHovering(hoveredNode, floorId, index)) setHoveredNode(null)
      }}
      // The handle takes the click, so a selected floor is not deselected by it. A finger's tap picks the node (v20 rule 5).
      onClick={(event) => {
        event.stopPropagation()
        if (tappedNode(event)) useUI.getState().setPickedNode({ kind: 'floor', id: floorId, index })
        // A finger's double tap is its double-click (v20 rule 1).
        if (doubleTap(event)) switcher.twice()
      }}
      onDoubleClick={(event) => {
        event.stopPropagation()
        if (!fromFinger(event)) switcher.twice()
      }}
    >
      <circleGeometry args={[HANDLE_RADIUS, 24]} />
      {/* Transparent, as its rim is, so the rim draws first. */}
      <meshBasicMaterial color={handleColor(hovered || held)} transparent depthTest={false} depthWrite={false} />
      <HandleRim shape="circle" radius={HANDLE_RADIUS} renderOrder={10} />
      {smooth ? <SmoothRing radius={HANDLE_RADIUS} color={handleColor(hovered || held)} renderOrder={10} /> : null}
    </mesh>
  )
}

/**
 * A platform: its top in the floor's material, its sides in the wall paint, both from the level floor up.
 * Casts and receives shadows; picked on either face. Where a cut shape overlaps it, one carved solid instead.
 */
function PlatformBody({ nodes, top, geometry, floor, surface, base }: { nodes: readonly Vec2[]; top: number; geometry: BufferGeometry; floor: FloorShape; surface: Surface; base: number }) {
  // v43 (SPEC v43 J3): its sides give way to the faces of the walls standing on the level's floor beside it.
  const beside = useFloorWallBodies(floor.levelId, top)
  const built = usePlatformSides(nodes, top, beside)
  // The sides come without texture coordinates: lay the pattern along each of them, in metres.
  // v43 (SPEC v43 J2): v counts from the house's ground (the platform's group stands at its level's base), u along the
  // level's runs.
  const runs = useLevelRuns(floor.levelId)
  const sides = useMemo(() => uprightFaceUVs(built, undefined, { lift: base, runs: runs.runs }), [built, base, runs])
  const carved = useCutPlatform(`platform:${floor.id}`, nodes, top, base, runs)
  // A glass floor's sides are glass too, and it casts and takes no shadow (SPEC v24 rules 1-3).
  const glass = isGlassFloor(floor.finish)
  const shadows = !glass
  const order = glass ? GLASS_RENDER_ORDER : 0
  const sideMaterial = glass ? floorMaterial(floor.finish) : wallMaterial(floor.sideFinish)
  if (carved) {
    const materials = [floorMaterial(floor.finish), sideMaterial]
    return <mesh geometry={carved} material={materials} castShadow={shadows} receiveShadow={shadows} renderOrder={order} userData={pickData({ parts: ['top', 'sides'] })} {...surface} />
  }
  return (
    <>
      <mesh geometry={geometry} material={floorMaterial(floor.finish)} castShadow={shadows} receiveShadow={shadows} renderOrder={order} userData={pickData({ part: 'top' })} {...surface} />
      <mesh geometry={sides} material={sideMaterial} castShadow={shadows} receiveShadow={shadows} renderOrder={order} userData={pickData({ part: 'sides' })} {...surface} />
    </>
  )
}

/**
 * A sunken floor's pit walls: from the floor's top up to the ground, facing in, in the wall paint (v13 rule 16);
 * in a room, up to the room floor's top around the pit, so no strip of grass shows at its rim (SPEC v14 rule 21).
 */
function PitSides({ nodes, top, floor, surface, rim, base }: { nodes: readonly Vec2[]; top: number; floor: FloorShape; surface: Surface; rim: number; base: number }) {
  const built = usePitSides(nodes, top, rim)
  const runs = useLevelRuns(floor.levelId)
  const sides = useMemo(() => uprightFaceUVs(built, undefined, { lift: base, runs: runs.runs }), [built, base, runs])
  return <mesh geometry={sides} material={wallMaterial(floor.sideFinish)} castShadow receiveShadow userData={pickData({ part: 'sides' })} {...surface} />
}

/** A flat floor on the ground: a sheet, carved where a cut shape overlaps it (SPEC v10 Q17). */
function GroundFloor({ nodes, top, geometry, floor, surface }: { nodes: readonly Vec2[]; top: number; geometry: BufferGeometry; floor: FloorShape; surface: Surface }) {
  const shown = useCutSheet(`floor:${floor.id}`, nodes, top, geometry, 0)
  const glass = isGlassFloor(floor.finish)
  return <mesh geometry={shown} material={floorMaterial(floor.finish)} receiveShadow={!glass} renderOrder={glass ? GLASS_RENDER_ORDER : 0} userData={pickData({ part: 'top' })} {...surface} />
}

// Everything here is measured from the floor's level, and the group stands it there.
function FloorView({ floor }: { floor: FloorShape }) {
  const { base, relation } = useLevelPlace(floor.levelId)
  // Any shown floor answers the select tool, whatever the active level.
  const selected = useUI((s) => s.selection?.kind === 'floor' && s.selection.id === floor.id)
  const selecting = useUI((s) => s.tool === 'select') && relation !== 'above'
  const painting = useUI((s) => s.tool === 'paint')
  // The measure tool reads its own rays against the floor (SPEC v14 rule 12); the floor's clicks stay the select tool's.
  const measuring = useUI((s) => s.tool === 'measure') && relation !== 'above'
  const holes = useStairHoles(floor.levelId)
  const rooms = useRooms(floor.levelId)
  // Chalk (SlabMesh's own) until the level's slab edge is set.
  const edge = useHouse(useShallow((s) => s.doc.levels.find((level) => level.id === floor.levelId)?.slabEdge))
  // v14: a hidden floor draws nothing, outline and points included.
  const hidden = useIsHidden('floor', floor)
  // Points are edit mode's (SPEC v9 Q7); leaving it hides them, which abandons a drag.
  const editing = useEditing()
  // v48 (SPEC v48 rule 10): a selected follower's source shows faintly.
  const glow = useSourceGlow(floor.id)
  // v48 (SPEC v48 rule 6): a linked follower's shape is its source's: no points, bends or + of its own.
  const handled = editing && floor.follower === undefined
  const { drag, handlersFor } = useNodeDrag(floor, selecting && handled)
  const { bend, handlersFor: bendHandlersFor } = useEdgeBend(floor, selecting && handled)
  // v46 (SPEC v46 rule 26): a blended floor's arrow pull (FloorSideArrows), which the floor draws itself, rounded.
  const pulled = useBlendDrag((s) => (s.pulling && s.live?.id === floor.id ? s.live : null))
  // v19: what is drawn is the outline with its curves (floorOutline): the nodes themselves while every edge is straight.
  // v46: a drag moves points, never their Smooth or Sharp, so the curves through Smooth points follow it.
  const shape = drag ? { nodes: drag.nodes, bulges: drag.bulges, smooth: floor.smooth } : bend ? bend.floor : (pulled ?? floor)
  const points = shape.nodes
  const nodes = floorOutline(shape)
  const curved = isCurvedFloor(shape)
  // Handles and the outline sit at the platform's top, or FLOOR_Y for a flat floor, as they always did.
  const top = platformTop(floor.height)
  // Every mesh is built from the flush outline: edges on a wall's line reach its face (SPEC v11 rule 2).
  // v42 (SPEC v42 rule F2): upstairs, edges over the walls below reach their far face.
  // v46 (SPEC v46 rules 18-22): with Smooth blend on, rounded: alone, or its share of the floors it fuses with, read
  // with a drag's points while one is in progress.
  // The stored floor itself while nothing is dragged, so its group is remembered; one object per drag move, so the floors
  // it fuses with read the same house (rule 26).
  const live = useMemo(
    () => (drag ? { ...floor, nodes: drag.nodes, bulges: drag.bulges } : bend ? { ...floor, nodes: bend.floor.nodes, bulges: bend.floor.bulges, smooth: bend.floor.smooth } : (pulled ?? floor)),
    [floor, drag, bend, pulled],
  )
  // Rule 26: a blended floor being dragged shows its live shape to the floors it fuses with; let go, the latch lifts.
  // A pull is shown and let go by its arrows.
  useEffect(() => {
    const { live: shown, pulling, show } = useBlendDrag.getState()
    if (pulling && shown?.id === floor.id) return
    if (live !== floor && floor.smoothBlend) show(live)
    else if (shown?.id === floor.id) {
      show(null)
      endLatch()
    }
  }, [live, floor])
  useEffect(
    () => () => {
      if (useBlendDrag.getState().live?.id !== floor.id) return
      useBlendDrag.getState().show(null)
      endLatch()
    },
    [floor.id],
  )
  const flushed = useFlushedOutline(floor.levelId, nodes, curved, floor.height, curved ? straightEdges(shape) : undefined, floor.id, live)
  // A flat floor covering no room sits a hair under the room floor, with no lip (SPEC v11 rule 3).
  const sheetTop = floor.height === 0 ? drawnFloorTop(rooms, nodes) : top
  const geometry = useFloorGeometry(flushed, sheetTop)
  // v42 (SPEC v42 rules F3, F4): less what the level's slabs or a later floor at this height draw instead.
  const preview = drag || bend || pulled ? shape : undefined
  const cuts = useFloorCuts(floor, preview)
  const cutTop = useHoledTop(flushed, cuts, sheetTop, geometry)
  const slabHoles = useMemo(() => [...holes, ...cuts], [holes, cuts])
  const patchOn = usePatchSlabs(floor, preview)
  const patchBody = useMemo(() => [...slabHoles, ...patchOn], [slabHoles, patchOn])
  const rim = useMemo(() => (floor.height < 0 ? pitRim(rooms, flushed) : 0), [floor.height, rooms, flushed])
  // v46 (SPEC v46 rule 25): a floor that rounds is outlined as drawn, rounded.
  const ring = roundnessOf(floor) > 0 ? flushed : nodes
  const outline = useMemo(() => [...ring, ring[0]].map(({ x, z }) => [x, top + OUTLINE_LIFT, z] as [number, number, number]), [ring, top])

  // Under any other tool the floor stays silent, so the press reaches the ground.
  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > clickSlop()) return
    event.stopPropagation()
    useUI.getState().setSelection({ kind: 'floor', id: floor.id })
  }

  if (relation === 'above' || hidden) return null
  const surface: Surface = {
    onClick: selecting ? select : undefined,
    // Always passed, so that an inert floor can become pickable again.
    raycast: selecting || painting || measuring ? Mesh.prototype.raycast : noRaycast,
  }

  return (
    <group position-y={base} userData={pickData({ selection: { kind: 'floor', id: floor.id } })}>
      {floor.height > 0 ? (
        <PlatformBody nodes={flushed} top={top} geometry={cutTop} floor={floor} surface={surface} base={base} />
      ) : floor.levelId === GROUND_LEVEL_ID ? (
        <>
          <GroundFloor nodes={flushed} top={sheetTop} geometry={cutTop} floor={floor} surface={surface} />
          {/* A sunken floor (v13): its pit's walls go down from its top to the ground, and the ground has the hole. */}
          {floor.height < 0 ? <PitSides nodes={flushed} top={sheetTop} floor={floor} surface={surface} rim={rim} base={base} /> : null}
        </>
      ) : (
        <>
          {/* v42 (SPEC v42 rule F3): a patch upstairs is a pad on the level's slabs, its underside on the level's floor,
              and past them a slab of its own under the pad; any other floor a slab from a slab's thickness down. */}
          <SlabMesh outline={flushed} holes={slabHoles} top={sheetTop} bottom={patchOn.length ? 0 : undefined} base={base} levelId={floor.levelId} material={floor.finish} edge={edge} userData={pickData({ parts: ['top', 'slabEdge'] })} {...surface} />
          {patchOn.length ? <SlabMesh outline={flushed} holes={patchBody} top={0} base={base} levelId={floor.levelId} material={floor.finish} edge={edge} userData={pickData({ parts: [null, 'slabEdge'] })} {...surface} /> : null}
        </>
      )}
      {drag || bend || pulled ? (
        <mesh geometry={geometry} material={previewMaterial(drag ? !drag.valid : bend ? bend.refused !== null : false)} position-y={PREVIEW_LIFT} raycast={noRaycast} />
      ) : null}
      {/* v19 (SPEC rule 5): a sunken water floor holds water 5 cm under its rim; drawn only, never picked or walked. */}
      {waterLevel(floor, sheetTop) !== null ? <WaterSurface outline={flushed} floor={floor} bottom={sheetTop} /> : null}
      {glow && !selected ? <Line points={outline} color={HANDLE_COLOR} lineWidth={2} transparent opacity={GLOW_OPACITY} raycast={noRaycast} /> : null}
      {selected && selecting ? (
        <>
          <Line points={outline} color={HANDLE_COLOR} lineWidth={3} raycast={noRaycast} />
          {handled
            ? points.map((node, index) => (
                <Handle key={index} floorId={floor.id} index={index} at={node} y={top + HANDLE_LIFT} held={drag?.index === index} smooth={!!floor.smooth?.[index]} handlers={handlersFor(index)} />
              ))
            : null}
          {handled && !drag
            ? points.map((_, index) => {
                // v46 (SPEC v46 rule 13): only an edge between two Sharp points has a bend of its own.
                if (floor.smooth?.[index] || floor.smooth?.[(index + 1) % points.length]) return null
                const edge = edgeOf(shape.nodes, floorBulges(shape), index)
                const middle = pointAt(edge, arcLength(edge) / 2)
                return <BendHandle key={`edge:${index}`} at={middle} y={top + HANDLE_LIFT} held={bend?.index === index} handlers={bendHandlersFor(index)} />
              })
            : null}
          {/* v46 (SPEC v46 rule 15): the + along its edges, a click adding a point there. */}
          {handled && !drag && !bend ? <EdgePlus kind="floor" id={floor.id} y={top + HANDLE_LIFT} /> : null}
        </>
      ) : null}
    </group>
  )
}

// Compared by value: every commit clones the whole doc, so identities always change.
const StoredFloor = memo(FloorView, (before, after) => JSON.stringify(before.floor) === JSON.stringify(after.floor))

export function StoredFloors() {
  const floors = useView((v) => v.floors)
  return Object.values(floors).map((floor) => <StoredFloor key={floor.id} floor={floor} />)
}
