// The selected roof's handles: its points (hover to mark one, drag to move it), the
// middle of each edge (drag to bend, double-click to straighten), the ridge or apex
// (drag for the pitch) and the eave (drag for the overhang).
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect } from 'react'
import { Plane, Vector3 } from 'three'
import { COLOR_POP } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { RoofShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { curveLength, curvePointAt } from '../walls'
import { snapInHouse } from './draft'
import { commitRoof } from './edit'
import {
  baseOf,
  eaveLine,
  edgeBulgeUnder,
  moveNode,
  overhangFromReach,
  paramOnLine,
  pitchForHeight,
  ridgeHandle,
  withBulge,
} from './handles'
import { edgeOf } from './outline'
import { reachFromOutline } from './roofGeometry'
import { useRoofDraft } from './roofDraft'
import { RoofHandle } from './RoofHandle'

const NODE_RADIUS = 0.13
const EDGE_RADIUS = 0.11
const SHAPE_RADIUS = 0.15
const CREAM = '#fbf4e6'
const UP = { x: 0, y: 1, z: 0 }

// The drag plane for points and edges: level with them, so they stay under the cursor.
const level = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()

function onBase(event: ThreeEvent<PointerEvent>, roof: RoofShape): Vec2 | null {
  level.constant = -baseOf(roof, useHouse.getState().doc)
  return event.ray.intersectPlane(level, hit) ? { x: hit.x, z: hit.z } : null
}

const dragNode = (index: number) => (event: ThreeEvent<PointerEvent>, from: RoofShape) => {
  const point = onBase(event, from)
  return point && moveNode(from, index, snapInHouse(point, useHouse.getState().doc, from.levelId))
}

const dragEdge = (index: number) => (event: ThreeEvent<PointerEvent>, from: RoofShape) => {
  const point = onBase(event, from)
  if (!point) return null
  const { a, b } = edgeOf(from.nodes, from.bulges, index)
  return withBulge(from, index, edgeBulgeUnder(a, b, point, Object.values(useHouse.getState().doc.walls)))
}

const dragRidge = (event: ThreeEvent<PointerEvent>, from: RoofShape) => {
  const base = baseOf(from, useHouse.getState().doc)
  const ridge = ridgeHandle(from, base)
  if (!ridge) return null
  // The height at which the pointer passes the upright line through the handle.
  const height = paramOnLine(event.ray.origin, event.ray.direction, { x: ridge.x, y: 0, z: ridge.z }, UP)
  return height === null ? null : { ...from, pitchDeg: pitchForHeight(from, height, base) }
}

const dragEave = (event: ThreeEvent<PointerEvent>, from: RoofShape) => {
  const line = eaveLine(from, baseOf(from, useHouse.getState().doc))
  if (!line) return null
  const reach = paramOnLine(event.ray.origin, event.ray.direction, line.origin, line.direction)
  return reach === null ? null : { ...from, overhang: overhangFromReach(reach) }
}

/** Clears the hover only if it is still this handle's: another may have taken it already. */
function clearHover(id: string, index: number): void {
  const { hoveredNode, setHoveredNode } = useUI.getState()
  if (hoveredNode?.kind === 'roof' && hoveredNode.id === id && hoveredNode.index === index) setHoveredNode(null)
}

function NodeHandle({ roof, shown, base, index }: { roof: RoofShape; shown: RoofShape; base: number; index: number }) {
  const { id } = roof
  const hovered = useUI((s) => s.hoveredNode?.kind === 'roof' && s.hoveredNode.id === id && s.hoveredNode.index === index)
  const dragged = useRoofDraft((s) => s.edit?.handle === `node:${index}`)
  // R3F sends no pointer-out for an object that is removed (hidden, deselected, deleted), so clear it here.
  useEffect(() => () => clearHover(id, index), [id, index])
  const p = shown.nodes[index]
  return (
    <RoofHandle
      roof={roof}
      name={`node:${index}`}
      position={{ x: p.x, y: base, z: p.z }}
      radius={NODE_RADIUS}
      color={hovered || dragged ? COLOR_POP : CREAM}
      label="Move roof point"
      drag={dragNode(index)}
      onHover={(over) => (over ? useUI.getState().setHoveredNode({ kind: 'roof', id, index }) : clearHover(id, index))}
    />
  )
}

function Handles({ roof }: { roof: RoofShape }) {
  const shown = useRoofDraft((s) => (s.edit?.from.id === roof.id ? s.edit.roof : roof))
  // Read from the store, not the draft: a level's height can change while the roof is selected.
  const base = useHouse((s) => baseOf(shown, s.doc))
  const ridge = ridgeHandle(shown, base)
  const eave = eaveLine(shown, base)
  return (
    <>
      {shown.nodes.map((_, index) => (
        <NodeHandle key={index} roof={roof} shown={shown} base={base} index={index} />
      ))}
      {/* A gable's edges stay straight. */}
      {shown.style === 'gable'
        ? null
        : shown.nodes.map((_, index) => {
            const edge = edgeOf(shown.nodes, shown.bulges, index)
            const middle = curvePointAt(edge, curveLength(edge) / 2)
            return (
              <RoofHandle
                key={index}
                roof={roof}
                name={`edge:${index}`}
                position={{ x: middle.x, y: base, z: middle.z }}
                radius={EDGE_RADIUS}
                color={COLOR_POP}
                label="Bend roof edge"
                drag={dragEdge(index)}
                onDoubleClick={() => commitRoof('Bend roof edge', roof, withBulge(roof, index, 0))}
              />
            )
          })}
      {ridge ? (
        <RoofHandle
          roof={roof}
          name="ridge"
          position={ridge}
          radius={SHAPE_RADIUS}
          color={COLOR_POP}
          label="Change roof pitch"
          drag={dragRidge}
        />
      ) : null}
      {eave ? (
        <RoofHandle
          roof={roof}
          name="eave"
          position={{
            x: eave.origin.x + eave.direction.x * reachFromOutline(shown.overhang),
            y: eave.origin.y + eave.direction.y * reachFromOutline(shown.overhang),
            z: eave.origin.z + eave.direction.z * reachFromOutline(shown.overhang),
          }}
          radius={SHAPE_RADIUS}
          color={CREAM}
          label="Change roof overhang"
          drag={dragEave}
        />
      ) : null}
    </>
  )
}

/** Mounted only in the select tool. */
export function RoofHandles() {
  const selectedId = useUI((s) => (s.selection?.kind === 'roof' ? s.selection.id : null))
  const roof = useHouse((s) => (selectedId ? s.doc.roofs[selectedId] : undefined))
  return roof ? <Handles key={roof.id} roof={roof} /> : null
}
