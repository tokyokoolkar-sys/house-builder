// The selected roof's handles. In edit mode (SPEC v9 Q7) its points (hover to mark one, drag to move
// it) and the middle of each edge (drag to bend, double-click to straighten). Otherwise, in build mode
// (SPEC v9 Q4–Q6, Q10, Q11): a side arrow on every edge (not a cone's: it has a radius arrow), a top arrow
// (a gable's pitch, a flat roof's thickness, a cone's pitch) and a wedge on each edge's eave for its overhang
// (a cone has the one). v49 (round 2 Q6, round 3 Q5): a round pitch handle in the middle of each slope. v57 (SPEC v57 rule
// 16): how high the roof stands above its walls, and a mansard's break; all of them in one crowd. A roof following a room or a floor keeps the handles that leave its
// outline alone (round 2 Q1): its pitch handles and top arrow, and a room's roof its wedges; never points or sides.
import { isFollowing, useAnyShut } from '../../core/visibility'
import type { ThreeEvent } from '@react-three/fiber'
import { useEffect, useMemo } from 'react'
import { Plane, Vector3 } from 'three'
import { MIN_SHAPE_NODES } from '../../core/constants'
import { levelRelation } from '../../core/levels'
import { lotSpan } from '../../core/lot'
import { outwardNormal } from '../../core/pullEdge'
import { useHouse } from '../../core/store'
import type { HoveredNode, HouseDoc, RoofShape, Vec2 } from '../../core/types'
import { useEditing, useUI } from '../../core/ui'
import { ArrowHandle, HANDLE_GAP_PX, type ArrowNumber } from '../../scene/ArrowHandle'
import { DEGREE_STEPS, METRE_STEPS, type Point3, type ValueRule } from '../../scene/arrowMath'
import { ALWAYS, useHandleCrowd, type HandleCrowd } from '../../scene/handleCrowd'
import { commonReach, tidied, useHandled } from '../../scene/handled'
import { acrossFrom, pullRule, sideNumber } from '../../scene/pullArrow'
import { thinText } from '../../scene/typedSize'
import { clearSnapMark, eventSnapRadius, objectSnapAllowed, useSnapMark } from '../snapping'
import { curveLength, curvePointAt } from '../walls'
import { snapInHouse, snapRoofBend } from './draft'
import { commitRoof, commitRoofs, editRoofs } from './edit'
import { useDormerPlacing } from './dormerEdit'
import { useHeldDormer } from './heldDormer'
import { eaveSupports, roofFacesOf } from './roofEdges'
import {
  aboveArrow,
  apexArrow,
  pitchShiftAfterDrag,
  pitchShiftRange,
  radiusArrow,
  ridgeArrow,
  sideArrow,
  thicknessArrow,
  wedgeArrow,
  type ArrowSpec,
} from './arrows'
import {
  BASE_RULE,
  PITCH_RULE,
  THICKNESS_RULE,
  degrees,
  metres,
  overhangRule,
  withField,
  type FieldKey,
} from './fields'
import { baseOf, edgeBulgeUnder, moveNode, shapeBendStep, withBulge } from './handles'
import { edgeOf, sampleOutline } from './outline'
import { CONE_RADIUS_MIN, coneRadius, grownCone, pulledRoof, radiusPullRule, shiftedPitches } from './pull'
import { useRoofDraft } from './roofDraft'
import { RoofHandle } from './RoofHandle'
import { switchSmoothPoint } from '../floors/smoothEdit'
import { hoverBend } from '../../scene/placing/bendHover'
import { EdgePlus } from '../../scene/placing/EdgePlus'
import { pointRefusal } from '../../scene/placing/addPoint'
import { drawnStyle } from './roofGeometry'
import { BREAK_RULE, breakAfterDrag, breakHandle, breakValue, dragRun, pitchAfterDrag, pitchHandles, pitchRule, pitchValue, withBreak, withPitch, type PitchKind } from './pitchHandles'

/** v49: which handles a following roof keeps: a room's roof its wedges too (it keeps an overhang per edge), a floor's not. */
type Linked = 'room' | 'floor' | null
const UP = { x: 0, y: 1, z: 0 }
/** v57: which stay where two come too close (SPEC v55 rule 32): the two that are new wait for what was always there */
const RANK = { outline: ALWAYS, top: ALWAYS, pitch: ALWAYS, overhang: ALWAYS, break: 1, above: 0 }

const NODE_RADIUS = 0.13
const EDGE_RADIUS = 0.11

// The drag plane for points and edges: level with them, so they stay under the cursor.
const level = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()

function onBase(event: ThreeEvent<PointerEvent>, roof: RoofShape): Vec2 | null {
  level.constant = -baseOf(roof, useHouse.getState().doc)
  return event.ray.intersectPlane(level, hit) ? { x: hit.x, z: hit.z } : null
}

const dragNode = (index: number) => (event: ThreeEvent<PointerEvent>, from: RoofShape) => {
  const point = onBase(event, from)
  if (!point) return null
  // The roof's own corners do not catch on its drag: it is the thing being moved (SPEC v11 rule 1).
  const y = baseOf(from, useHouse.getState().doc)
  const snapped = snapInHouse(point, useHouse.getState().doc, from.levelId, {
    radius: eventSnapRadius(event, point, y),
    ctrlKey: event.nativeEvent.ctrlKey,
    y,
    exclude: new Set([from.id]),
  })
  return moveNode(from, index, snapped)
}

/** A bend follows the pointer; within the snap reach of a smooth bend it catches there, with the marker at the edge's middle. */
const dragEdge = (index: number) => (event: ThreeEvent<PointerEvent>, from: RoofShape) => {
  const point = onBase(event, from)
  if (!point) return null
  const { a, b } = edgeOf(from.nodes, from.bulges, index)
  // v46 (SPEC v46 rule 14): in 5 cm steps, 1 cm with Shift.
  const raw = edgeBulgeUnder(a, b, point, Object.values(useHouse.getState().doc.walls), shapeBendStep(event.nativeEvent))
  const y = baseOf(from, useHouse.getState().doc)
  const smooth = objectSnapAllowed(event.nativeEvent)
    ? snapRoofBend(raw, from, index, eventSnapRadius(event, point, y))
    : null
  if (smooth === null) {
    clearSnapMark()
    return withBulge(from, index, raw)
  }
  const bent = withBulge(from, index, smooth)
  const edge = edgeOf(bent.nodes, bent.bulges, index)
  useSnapMark.getState().show({ at: curvePointAt(edge, curveLength(edge) / 2), mark: 'mid', y })
  return bent
}

/** Clears the hover only if it is still this handle's: another may have taken it already. */
function clearHover(id: string, index: number): void {
  const { hoveredNode, setHoveredNode } = useUI.getState()
  if (hoveredNode?.kind === 'roof' && hoveredNode.id === id && hoveredNode.index === index) setHoveredNode(null)
}

const isRoofNode = (node: HoveredNode | null, id: string, index: number) => node?.kind === 'roof' && node.id === id && node.index === index

function NodeHandle({ roof, shown, base, index }: { roof: RoofShape; shown: RoofShape; base: number; index: number }) {
  const { id } = roof
  // R3F sends no pointer-out for an object that is removed (hidden, deselected, deleted), so clear it here; a finger's
  // pick with it (v20 rule 5).
  useEffect(
    () => () => {
      clearHover(id, index)
      const { pickedNode, setPickedNode } = useUI.getState()
      if (isRoofNode(pickedNode, id, index)) setPickedNode(null)
    },
    [id, index],
  )
  // v20 rule 5: the node a finger picked is drawn as hovered.
  const picked = useUI((s) => isRoofNode(s.pickedNode, id, index))
  // v46 (SPEC v46 rules 10, 11): a double-click switches a flat roof's point Smooth or Sharp (a pitched roof's is
  // refused); a Smooth one wears a ring while the roof is flat.
  const p = shown.nodes[index]
  return (
    <RoofHandle
      roof={roof}
      name={`node:${index}`}
      position={{ x: p.x, y: base, z: p.z }}
      radius={NODE_RADIUS}
      label="Move roof point"
      drag={dragNode(index)}
      onHover={(over) => (over ? useUI.getState().setHoveredNode({ kind: 'roof', id, index }) : clearHover(id, index))}
      onTap={() => useUI.getState().setPickedNode({ kind: 'roof', id, index })}
      lit={picked}
      ring={shown.style === 'flat' && !!shown.smooth?.[index]}
      onDoubleClick={() => switchSmoothPoint('roof', id, index)}
    />
  )
}

interface RoofArrowProps {
  roof: RoofShape
  /** names the arrow among the roof's: "side:2", "wedge:0", "top", "radius" */
  name: string
  /** what it looks like; a wedge is the overhang's */
  shape?: 'arrow' | 'wedge' | 'ball' | 'double'
  crowd: HandleCrowd
  rank: number
  spec: ArrowSpec
  value: number
  /** its range and steps; a range that depends on the roof is read from the roof as the drag began, so it holds still while pulled */
  rule: ValueRule | ((from: RoofShape) => ValueRule)
  /** how the value reads while held, given the roof as the drag began */
  format: (value: number, from: RoofShape) => string
  /** the undo step's name */
  label: string
  /** the roof a new value asks for, from the roof as the drag began; a message instead refuses the value */
  apply: (from: RoofShape, value: number) => RoofShape | string
  /** the value a pull of `along` metres asks for, from the roof as the drag began; left out: start + along */
  valueAt?: (along: number, start: number, from: RoofShape) => number
  /** the arrow was pulled */
  onUse?: () => void
  /** how far clear of its place it is drawn, on screen; left out, HANDLE_GAP_PX. A pitch ball sits on its slope: 0 */
  gapPx?: number
  /** v57: how its number differs from its value */
  number: ArrowNumber
  /** v57 (SPEC v57 rule 26): the others selected with it, for a value they may have too */
  others?: readonly RoofShape[]
  of?: OfEach
}

/** A value as each of several roofs has it. */
interface OfEach {
  /** null for a roof that has no such value, which stays as it is */
  read: (roof: RoofShape) => number | null
  rule: (roof: RoofShape) => ValueRule
  write: (roof: RoofShape, value: number) => RoofShape
}

/**
 * One arrow of the roof, started clear of the roof: previews through the roof draft while held, one commit on release. Of several, all
 * that have its value go by as much, and a typed one is given to each.
 */
export function RoofArrow({ roof, name, shape, crowd, rank, spec, value, rule, format, label, apply, valueAt, onUse, gapPx = HANDLE_GAP_PX, number, others = [], of }: RoofArrowProps) {
  const handle = `arrow:${name}`
  // The roof as the drag began: the draft's source while one is held, else the roof itself.
  const began = (): RoofShape => {
    const { edit } = useRoofDraft.getState()
    return edit?.handle === handle ? edit.from : roof
  }
  const alike = of ? others.flatMap((one) => ((own) => (own === null ? [] : [{ one, own }]))(of.read(one))) : []
  const own = typeof rule === 'function' ? rule(began()) : rule
  // As the drag began: `value` goes along with it.
  const start = of?.read(began()) ?? value
  const reach = alike.length > 0 ? { ...own, ...commonReach([...alike.map((each) => ({ value: each.own, ...of!.rule(each.one) })), { value: start, min: own.min, max: own.max }]) } : own
  const typed: ArrowNumber | undefined =
    of && others.length > 0 && !number.onlyHeld
      ? {
          rule: { min: own.min, max: own.max, step: own.fineStep },
          several: true,
          onType: (to) => editRoofs(label, [...others, roof].map(({ id }) => id), (one) => (of.read(one) === null ? one : of.write(one, to))),
        }
      : undefined
  return (
    <ArrowHandle
      name={name}
      shape={shape}
      crowd={crowd}
      rank={rank}
      at={spec.at}
      direction={spec.direction}
      gapPx={gapPx}
      value={value}
      rule={reach}
      format={(held) => format(held, began())}
      number={typed ? { ...number, ...typed } : number}
      label={label}
      valueAt={valueAt && ((along, start) => valueAt(along, start, began()))}
      onDrag={(next) => {
        const from = began()
        onUse?.()
        const result = apply(from, next)
        // Refused: the draft stays where it was, and the arrow walks back to the last value that was not.
        if (typeof result === 'string') return result
        const also = alike.map(({ one, own: was }) => ({ from: one, roof: of!.write(one, tidied(was + next - start)) }))
        useRoofDraft.getState().setEdit({ from, roof: result, handle, ...(also.length > 0 ? { also } : {}) })
      }}
      onEnd={(accepted) => {
        const { edit, setEdit } = useRoofDraft.getState()
        if (edit?.handle !== handle) return
        setEdit(null)
        if (accepted !== null) commitRoofs(label, [...(edit.also ?? []), edit].map(({ from, roof: to }) => ({ from, to })))
      }}
    />
  )
}

/** An arrow whose place is not a number (a roof dragged to nothing) is not drawn. */
const placed = (spec: ArrowSpec | null): spec is ArrowSpec =>
  spec !== null && [spec.at, spec.direction].every((p: Point3) => Number.isFinite(p.x + p.y + p.z))

/** How far a roof's outline reaches in from the middle of each side. */
function acrossOf({ nodes, bulges }: RoofShape): number[] {
  const ring = bulges.some((bulge) => bulge !== 0) ? sampleOutline(nodes, bulges) : nodes
  return nodes.map((_, i) => {
    const edge = edgeOf(nodes, bulges, i)
    return acrossFrom(ring, curvePointAt(edge, curveLength(edge) / 2), outwardNormal(nodes, bulges, i))
  })
}

const always = (rule: ValueRule) => () => rule
const ABOVE: OfEach = { read: ({ baseOffset }) => baseOffset, rule: always(BASE_RULE), write: (roof, value) => withField(roof, 'baseOffset', value, 0) }
const THICK: OfEach = { read: (roof) => (drawnStyle(roof) === 'flat' ? roof.slabThickness : null), rule: always(THICKNESS_RULE), write: (roof, value) => withField(roof, 'slabThickness', value, 0) }
const BREAK: OfEach = { read: (roof) => (roof.style === 'mansard' ? breakValue(roof) : null), rule: always(BREAK_RULE), write: withBreak }
const CONE: OfEach = { read: (roof) => (drawnStyle(roof) === 'cone' ? roof.pitchDeg : null), rule: always(PITCH_RULE), write: (roof, value) => withField(roof, 'pitchDeg', value, 0) }
/** Of a gable, both slopes together: how far they have moved. */
const RIDGE: OfEach = { read: (roof) => (drawnStyle(roof) === 'gable' ? 0 : null), rule: (roof) => ({ ...pitchShiftRange(roof), ...DEGREE_STEPS }), write: shiftedPitches }

const TWO_SLOPES: readonly RoofShape['style'][] = ['gable', 'butterfly']
/** Which slopes a style has a pitch for. */
const kindsOf = ({ style }: RoofShape): readonly PitchKind[] =>
  style === 'mansard' ? ['lower', 'upper'] : TWO_SLOPES.includes(style) ? ['a', 'b'] : style === 'shed' || style === 'hip' ? ['a'] : []
const slope = (kind: PitchKind): OfEach => ({
  read: (roof) => (kindsOf(roof).includes(kind) ? pitchValue(roof, kind) : null),
  rule: always(pitchRule(kind)),
  write: (roof, value) => withPitch(roof, kind, value),
})

/** `others`: those selected with it. What belongs to one edge (a side, an overhang) is there for one roof alone, for the edges of two are not each other's. */
function RoofArrows({ roof, shown, base, linked, others }: { roof: RoofShape; shown: RoofShape; base: number; linked: Linked; others: readonly RoofShape[] }) {
  const baseOfDoc = (from: RoofShape) => baseOf(from, useHouse.getState().doc)
  const field = (key: FieldKey, edge = 0) => (from: RoofShape, value: number) => withField(from, key, value, edge)
  /** the card's Overhang follows the edge whose arrow was used last */
  const remember = (edge: number) => () => useRoofDraft.getState().setSelectedEdge(roof.id, edge)
  const crowd = useHandleCrowd()
  const arrows: React.ReactNode[] = []
  // What holds up each edge: the eaves, and so the side arrows and wedges on them, sit out from its face. A flat roof's
  // support, a pitched edge's outer wall face (a cone's largest), and the faces a pitched roof is built on (R2).
  const doc = useHouse((s) => s.doc)
  const held = useRoofDraft((s) => (s.edit?.from.id === roof.id ? s.edit.handle : null))
  const supports = eaveSupports(doc, shown)
  const faces = roofFacesOf(doc, shown)
  const facesOf = (from: RoofShape) => roofFacesOf(useHouse.getState().doc, from)
  const cone = drawnStyle(shown) === 'cone'
  // v57: how far it is across from each side, and a cone's radius, as the roof is stored: what is pulled is added to that.
  const across = useMemo(() => acrossOf(roof), [roof])
  const radiusNow = coneRadius(roof) ?? 0

  // A cone is pulled by its radius arrow, and an outline of two curved edges has no neighbours to stretch. A linked
  // roof's outline is its room's or floor's.
  const alone = others.length === 0
  if (alone && !linked && !cone && shown.nodes.length >= MIN_SHAPE_NODES) {
    shown.nodes.forEach((_, i) => {
      // v49: an edge stopped at a taller wall's face (EdgeFace.stop) is held there: nothing to pull out.
      if (faces?.[i]?.stop !== undefined) return
      const spec = sideArrow(shown, i, base, supports[i], faces)
      if (!placed(spec)) return
      arrows.push(
        <RoofArrow
          key={`side:${i}`}
          roof={roof}
          name={`side:${i}`}
          crowd={crowd}
          rank={RANK.outline}
          spec={spec}
          value={0}
          rule={pullRule(doc)}
          format={metres}
          number={sideNumber(across[i], roof.nodes.length, doc)}
          label="Resize roof"
          apply={(from, pull) => pulledRoof(from, i, pull, useHouse.getState().doc)}
          onUse={remember(i)}
        />,
      )
    })
  }

  const radius = linked || !alone ? null : radiusArrow(shown, base)
  if (placed(radius)) {
    arrows.push(
      <RoofArrow
        key="radius"
        roof={roof}
        name="radius"
        crowd={crowd}
        rank={RANK.outline}
        spec={radius}
        value={0}
        rule={(from) => radiusPullRule(from, useHouse.getState().doc)}
        format={metres}
        number={{ word: 'Radius', named: true, of: (pull) => radiusNow + pull, to: (size) => size - radiusNow, rule: { min: CONE_RADIUS_MIN, max: lotSpan(doc), step: METRE_STEPS.fineStep } }}
        label="Resize roof"
        apply={(from, pull) => grownCone(from, pull, useHouse.getState().doc)}
      />,
    )
  }

  // A wedge per edge; a cone has the one, on edge 0, which sets every edge's overhang together. A floor's roof takes one
  // overhang all round from its follower (v48), so none.
  for (let i = 0; i < (linked === 'floor' || !alone ? 0 : cone ? 1 : shown.nodes.length); i++) {
    // v49: nor an overhang on an edge stopped at a taller wall's face: it has none.
    if (!cone && faces?.[i]?.stop !== undefined) continue
    const spec = wedgeArrow(shown, i, base, supports[i], faces)
    if (!placed(spec)) continue
    arrows.push(
      <RoofArrow
        key={`wedge:${i}`}
        roof={roof}
        name={`wedge:${i}`}
        shape="wedge"
        crowd={crowd}
        rank={RANK.overhang}
        spec={spec}
        value={shown.overhangs[i]}
        rule={overhangRule(roof.style)}
        format={metres}
        number={{ word: 'Overhang' }}
        label="Change roof overhang"
        apply={field('overhang', i)}
        onUse={remember(i)}
      />,
    )
  }

  // The one top arrow: a gable's ridge, a cone's apex or a flat roof's top.
  const ridge = ridgeArrow(shown, base, faces)
  if (placed(ridge)) {
    arrows.push(
      <RoofArrow
        key="top"
        roof={roof}
        name="top"
        crowd={crowd}
        rank={RANK.top}
        spec={ridge}
        others={others}
        of={RIDGE}
        // The value is how far both slopes have moved, so it starts at 0 and its range is the roof's as it began.
        value={0}
        rule={(from) => ({ ...pitchShiftRange(from), ...DEGREE_STEPS })}
        // It moves two slopes, and each says its own at its ball.
        number={{ word: 'Slopes', onlyHeld: true }}
        format={(shift, from) => `${degrees(from.pitchDeg + shift)} / ${degrees(from.pitchDegB + shift)}`}
        label="Change roof pitch"
        apply={shiftedPitches}
        // The ridge follows the pointer's height.
        valueAt={(along, _start, from) => pitchShiftAfterDrag(from, along, facesOf(from))}
      />,
    )
  }

  const apex = apexArrow(shown, base, faces)
  if (placed(apex)) {
    arrows.push(
      <RoofArrow
        key="top"
        roof={roof}
        name="top"
        crowd={crowd}
        rank={RANK.top}
        spec={apex}
        value={shown.pitchDeg}
        rule={PITCH_RULE}
        format={degrees}
        others={others}
        of={CONE}
        number={{ word: 'Slope' }}
        label="Change roof pitch"
        apply={field('pitchDeg')}
        // The apex follows the pointer's height over a base the cone's radius wide.
        valueAt={(along, start, from) => {
          const run = apexArrow(from, baseOfDoc(from), facesOf(from))?.run ?? 1
          return (Math.atan(Math.tan((start * Math.PI) / 180) + along / run) * 180) / Math.PI
        }}
      />,
    )
  }

  // v49: a ball in the middle of each slope, lifted to make that slope steeper; it rises with the pointer by how far it
  // rose for one more tan of its pitch as the drag began (dragRun).
  const top = base - shown.baseOffset
  const balls = pitchHandles(shown, top, faces)
  // A ball held in a drag stays, where the drag began, while its slope narrows under MIN_RUN: gone, its drag would end
  // unkept.
  const kept = held?.startsWith('arrow:pitch:') && !balls.some(({ kind }) => held === `arrow:pitch:${kind}`)
    ? pitchHandles(roof, top, roofFacesOf(doc, roof)).filter(({ kind }) => held === `arrow:pitch:${kind}`)
    : []
  for (const handle of [...balls, ...kept]) {
    const name = `pitch:${handle.kind}`
    arrows.push(
      <RoofArrow
        key={name}
        roof={roof}
        name={name}
        shape="ball"
        crowd={crowd}
        rank={RANK.pitch}
        gapPx={0}
        spec={{ at: handle.at, direction: UP }}
        value={pitchValue(shown, handle.kind)}
        rule={pitchRule(handle.kind)}
        format={degrees}
        others={others}
        of={slope(handle.kind)}
        number={{ word: 'Slope' }}
        label="Change roof pitch"
        apply={(from, value) => withPitch(from, handle.kind, value)}
        valueAt={(along, start, from) => {
          return pitchAfterDrag(start, along, dragRun(from, baseOfDoc(from) - from.baseOffset, handle.kind, facesOf(from)))
        }}
      />,
    )
  }

  const thickness = thicknessArrow(shown, base)
  if (placed(thickness)) {
    arrows.push(
      <RoofArrow
        key="top"
        roof={roof}
        name="top"
        crowd={crowd}
        rank={RANK.top}
        spec={thickness}
        value={shown.slabThickness}
        rule={THICKNESS_RULE}
        format={thinText}
        others={others}
        of={THICK}
        number={{ word: 'Thickness' }}
        label="Change roof thickness"
        apply={field('slabThickness')}
      />,
    )
  }

  // v57: a mansard's break, as its card's field sets it; it follows the pointer's height.
  const broken = breakHandle(shown, top, faces)
  if (broken) {
    arrows.push(
      <RoofArrow
        key="break"
        roof={roof}
        name="break"
        shape="double"
        crowd={crowd}
        rank={RANK.break}
        gapPx={0}
        spec={{ at: broken.at, direction: UP }}
        value={breakValue(shown)}
        rule={BREAK_RULE}
        format={metres}
        others={others}
        of={BREAK}
        number={{ word: 'Break', named: true }}
        label="Change roof break"
        apply={withBreak}
        valueAt={(along, start, from) => breakAfterDrag(start, along, breakHandle(from, baseOfDoc(from) - from.baseOffset, facesOf(from))?.reach ?? start)}
      />,
    )
  }

  arrows.push(
    <RoofArrow
      key="above"
      roof={roof}
      name="above"
      shape="double"
      crowd={crowd}
      rank={RANK.above}
      gapPx={0}
      spec={aboveArrow(shown, base, supports, faces)}
      value={shown.baseOffset}
      rule={BASE_RULE}
      format={metres}
      others={others}
      of={ABOVE}
      number={{ word: 'Above walls', named: true }}
      label="Change roof above walls"
      apply={field('baseOffset')}
    />,
  )
  return <>{arrows}</>
}

/** The points and bend spheres, for edit mode. */
function PointHandles({ roof, shown, base }: { roof: RoofShape; shown: RoofShape; base: number }) {
  return (
    <>
      {shown.nodes.map((_, index) => (
        <NodeHandle key={index} roof={roof} shown={shown} base={base} index={index} />
      ))}
      {/* A gable's edges stay straight, and so do a shed's, a butterfly's and a hip's (v15). */}
      {shown.style !== 'flat' && shown.style !== 'cone'
        ? null
        : shown.nodes.map((_, index) => {
            // v46 (SPEC v46 rule 13): only an edge between two Sharp points has a bend of its own.
            if (shown.style === 'flat' && (shown.smooth?.[index] || shown.smooth?.[(index + 1) % shown.nodes.length])) return null
            const edge = edgeOf(shown.nodes, shown.bulges, index)
            const middle = curvePointAt(edge, curveLength(edge) / 2)
            return (
              <RoofHandle
                key={index}
                roof={roof}
                name={`edge:${index}`}
                position={{ x: middle.x, y: base, z: middle.z }}
                radius={EDGE_RADIUS}
                label="Bend roof edge"
                drag={dragEdge(index)}
                onHover={(over) => hoverBend(`roof:${roof.id}:${index}`, over)}
                onDoubleClick={() => commitRoof('Bend roof edge', roof, withBulge(roof, index, 0))}
              />
            )
          })}
      {/* v46 (SPEC v46 rule 15): the + along its edges, a click adding a point there. */}
      {/* Only where a click could add one: never on a roof that stands on its 4 points or a circle. */}
      {pointRefusal(roof.style) === null ? <EdgePlus kind="roof" id={roof.id} y={base} /> : null}
    </>
  )
}

function Handles({ roof, linked, others }: { roof: RoofShape; linked: Linked; others: readonly RoofShape[] }) {
  const shown = useRoofDraft((s) => (s.edit?.from.id === roof.id ? s.edit.roof : roof))
  // The snap marker lives for one drag: it clears when the drag releases or is cancelled, and when this goes.
  const dragging = useRoofDraft((s) => s.edit !== null)
  useEffect(() => {
    if (!dragging) clearSnapMark()
  }, [dragging])
  useEffect(() => () => clearSnapMark(), [])
  // Read from the store, not the draft: a level's height can change while the roof is selected.
  const base = useHouse((s) => baseOf(shown, s.doc))
  const editing = useEditing()
  // Switching mode unmounts the other set, which abandons a drag in it. A linked roof has no points to move, and several have none.
  if (editing && others.length === 0) return linked ? null : <PointHandles roof={roof} shown={shown} base={base} />
  return <RoofArrows roof={roof} shown={shown} base={base} linked={linked} others={others} />
}

/** What a roof follows, of those that leave it handles. v48 (rule 6): any other follower's part has none at all, 'none'. */
function linkedTo(doc: HouseDoc, roof: RoofShape): Linked | 'none' {
  const pair = roof.follower === undefined ? undefined : doc.followers?.[roof.follower]?.pair
  return pair === 'room-roof' ? 'room' : pair === 'floor-roof' ? 'floor' : isFollowing(roof) ? 'none' : null
}

/** Mounted only in the select tool: on the roof selected last, for all of them (SPEC v57 rule 26). */
export function RoofHandles() {
  const ids = useHandled('roof')
  const doc = useHouse((s) => s.doc)
  const roofs = useMemo(() => ids.flatMap((id) => doc.roofs[id] ?? []), [ids, doc.roofs])
  const shut = useAnyShut('roof', roofs)
  const above = useUI((s) => roofs.some(({ levelId }) => levelRelation(doc, levelId, s.activeLevelId) === 'above'))
  // v57 (SPEC v57 rule 18): the roof's own wait while one of its dormers is held.
  const dormer = useHeldDormer((s) => s.held !== null)
  // And while a new one waits to be placed on it: the pointer is for that.
  const armed = useDormerPlacing((s) => s.roofId !== null)
  const roof = roofs.at(-1)
  if (!roof || shut || above || dormer || armed || roofs.some((one) => linkedTo(doc, one) === 'none')) return null
  return <Handles key={roof.id} roof={roof} linked={linkedTo(doc, roof) as Linked} others={roofs.slice(0, -1)} />
}
