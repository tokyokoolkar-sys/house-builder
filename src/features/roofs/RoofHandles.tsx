// The selected roof's handles: its points (hover to mark one, drag to move it), the middle of each
// edge (drag to bend, double-click to straighten), and its arrows (SPEC v7 Q13–Q15): an overhang
// arrow on every edge, a pitch arrow on each gable slope or a cone's apex, the base height under
// the roof and, on a flat one, its thickness on top.
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect } from 'react'
import { Plane, Vector3 } from 'three'
import { COLOR_POP } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { RoofShape, Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { ArrowHandle } from '../../scene/ArrowHandle'
import type { Point3, ValueRule } from '../../scene/arrowMath'
import { curveLength, curvePointAt } from '../walls'
import { snapInHouse } from './draft'
import { commitRoof } from './edit'
import { edgeSupports } from './edgeSupports'
import { apexArrow, baseArrow, gablePitchArrow, overhangArrow, pitchAfterDrag, thicknessArrow, type ArrowSpec } from './arrows'
import {
  BASE_RULE,
  OVERHANG_RULE,
  PITCH_RULE,
  THICKNESS_RULE,
  degrees,
  metres,
  withField,
  type FieldKey,
} from './fields'
import { baseOf, edgeBulgeUnder, moveNode, withBulge } from './handles'
import { edgeOf } from './outline'
import { useRoofDraft } from './roofDraft'
import { RoofHandle } from './RoofHandle'

const NODE_RADIUS = 0.13
const EDGE_RADIUS = 0.11
const CREAM = '#fbf4e6'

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

interface RoofArrowProps {
  roof: RoofShape
  /** names the arrow among the roof's: "overhang:2", "pitch:a", "base" */
  name: string
  spec: ArrowSpec
  value: number
  rule: ValueRule
  format: (value: number) => string
  /** the undo step's name */
  label: string
  /** the roof a new value asks for, from the roof as the drag began */
  apply: (from: RoofShape, value: number) => RoofShape
  /** the value a pull of `along` metres asks for, from the roof as the drag began; left out: start + along */
  valueAt?: (along: number, start: number, from: RoofShape) => number
  /** the arrow was pulled */
  onUse?: () => void
}

/** One arrow of the roof: previews through the roof draft while held, one commit on release. */
function RoofArrow({ roof, name, spec, value, rule, format, label, apply, valueAt, onUse }: RoofArrowProps) {
  const handle = `arrow:${name}`
  // The roof as the drag began: the draft's source while one is held, else the roof itself.
  const began = (): RoofShape => {
    const { edit } = useRoofDraft.getState()
    return edit?.handle === handle ? edit.from : roof
  }
  return (
    <ArrowHandle
      name={name}
      at={spec.at}
      direction={spec.direction}
      value={value}
      rule={rule}
      format={format}
      label={label}
      valueAt={valueAt && ((along, start) => valueAt(along, start, began()))}
      onDrag={(next) => {
        const from = began()
        onUse?.()
        useRoofDraft.getState().setEdit({ from, roof: apply(from, next), handle })
      }}
      onEnd={(accepted) => {
        const { edit, setEdit } = useRoofDraft.getState()
        if (edit?.handle !== handle) return
        setEdit(null)
        if (accepted !== null) commitRoof(label, edit.from, edit.roof)
      }}
    />
  )
}

/** An arrow whose place is not a number (a roof dragged to nothing) is not drawn. */
const placed = (spec: ArrowSpec | null): spec is ArrowSpec =>
  spec !== null && [spec.at, spec.direction].every((p: Point3) => Number.isFinite(p.x + p.y + p.z))

function RoofArrows({ roof, shown, base }: { roof: RoofShape; shown: RoofShape; base: number }) {
  const baseOfDoc = (from: RoofShape) => baseOf(from, useHouse.getState().doc)
  const field = (key: FieldKey, edge = 0) => (from: RoofShape, value: number) => withField(from, key, value, edge)
  const arrows: React.ReactNode[] = []
  // What holds up each edge: the eaves, and so the arrows, sit out from its face.
  const doc = useHouse((s) => s.doc)
  const supports = edgeSupports(doc, shown)

  shown.nodes.forEach((_, i) => {
    const spec = overhangArrow(shown, i, base, supports[i])
    if (!placed(spec)) return
    arrows.push(
      <RoofArrow
        key={`overhang:${i}`}
        roof={roof}
        name={`overhang:${i}`}
        spec={spec}
        value={shown.overhangs[i]}
        rule={OVERHANG_RULE}
        format={metres}
        label="Change roof overhang"
        apply={field('overhang', i)}
        onUse={() => useRoofDraft.getState().setSelectedEdge(roof.id, i)}
      />,
    )
  })

  const slopes = ([0, 1] as const).map((side) => ({ side, spec: gablePitchArrow(shown, base, side) }))
  for (const { side, spec } of slopes) {
    if (!spec || !placed(spec)) continue
    arrows.push(
      <RoofArrow
        key={`pitch:${side}`}
        roof={roof}
        name={side === 0 ? 'pitch:a' : 'pitch:b'}
        spec={spec}
        value={side === 0 ? shown.pitchDeg : shown.pitchDegB}
        rule={PITCH_RULE}
        format={degrees}
        label="Change roof pitch"
        apply={field(side === 0 ? 'pitchDeg' : 'pitchDegB')}
        valueAt={(along, start, from) => pitchAfterDrag(gablePitchArrow(from, baseOfDoc(from), side)?.run ?? 1, start, along)}
      />,
    )
  }

  const apex = apexArrow(shown, base)
  if (apex && placed(apex)) {
    arrows.push(
      <RoofArrow
        key="pitch"
        roof={roof}
        name="pitch"
        spec={apex}
        value={shown.pitchDeg}
        rule={PITCH_RULE}
        format={degrees}
        label="Change roof pitch"
        apply={field('pitchDeg')}
        // The apex follows the pointer's height over a base the cone's radius wide.
        valueAt={(along, start, from) => {
          const run = apexArrow(from, baseOfDoc(from))?.run ?? 1
          return (Math.atan(Math.tan((start * Math.PI) / 180) + along / run) * 180) / Math.PI
        }}
      />,
    )
  }

  arrows.push(
    <RoofArrow
      key="base"
      roof={roof}
      name="base"
      spec={baseArrow(shown, base)}
      value={shown.baseOffset}
      rule={BASE_RULE}
      format={metres}
      label="Change roof base height"
      apply={field('baseOffset')}
      // The arrow points down: pulling along it lowers the roof.
      valueAt={(along, start) => start - along}
    />,
  )

  const thickness = thicknessArrow(shown, base)
  if (thickness && placed(thickness)) {
    arrows.push(
      <RoofArrow
        key="thickness"
        roof={roof}
        name="thickness"
        spec={thickness}
        value={shown.slabThickness}
        rule={THICKNESS_RULE}
        format={metres}
        label="Change roof thickness"
        apply={field('slabThickness')}
      />,
    )
  }
  return <>{arrows}</>
}

function Handles({ roof }: { roof: RoofShape }) {
  const shown = useRoofDraft((s) => (s.edit?.from.id === roof.id ? s.edit.roof : roof))
  // Read from the store, not the draft: a level's height can change while the roof is selected.
  const base = useHouse((s) => baseOf(shown, s.doc))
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
      <RoofArrows roof={roof} shown={shown} base={base} />
    </>
  )
}

/** Mounted only in the select tool. */
export function RoofHandles() {
  const selectedId = useUI((s) => (s.selection?.kind === 'roof' ? s.selection.id : null))
  const roof = useHouse((s) => (selectedId ? s.doc.roofs[selectedId] : undefined))
  return roof ? <Handles key={roof.id} roof={roof} /> : null
}
