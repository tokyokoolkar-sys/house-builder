// v22 (SPEC v22 N3): the plan's dimension chains, when the Dimensions switch is on, in Plan only: lines with end
// ticks, each length written over its line (DOM text). Never picked.
import { Html } from '@react-three/drei'
import { Line } from '../../scene/lines/Line'
import { useMemo } from 'react'
import { FLOOR_Y } from '../../core/constants'
import { useActiveLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { dimensionChains, lengthText, outerFaces, type DimensionChain, type DimensionSegment } from './dimensions'
import { useDimensions } from './dimensionsStore'
import { PLAN_TEXT } from './planText'

const LINE_COLOR = '#3a3632'
/** half a tick's length, metres */
const TICK = 0.12
/** over the floor, so a slab or the ground never hides a line */
const LIFT = FLOOR_Y + 0.05
const noRaycast = () => null
// -z is up the screen in Plan: a chain along x has its text above it, one along z to its left, turned to read upward.
const ALONG_X = { ...PLAN_TEXT, transform: 'translate(-50%, calc(-100% - 2px))' }
const ALONG_Z = { ...PLAN_TEXT, transform: 'translate(-50%, -50%) rotate(-90deg) translateY(calc(-50% - 2px))' }

type Point3 = [number, number, number]
const at = (p: Vec2): Point3 => [p.x, LIFT, p.z]

/** A tick across the line at p: a short slash at 45 degrees, as dimension ticks are drawn. */
function tick(p: Vec2): Point3[] {
  return [at({ x: p.x - TICK, z: p.z + TICK }), at({ x: p.x + TICK, z: p.z - TICK })]
}

function Segment({ segment, alongX }: { segment: DimensionSegment; alongX: boolean }) {
  const { a, b, length } = segment
  return (
    <>
      <Line points={[at(a), at(b)]} color={LINE_COLOR} lineWidth={1} depthTest={false} renderOrder={10} raycast={noRaycast} />
      <Line points={tick(a)} color={LINE_COLOR} lineWidth={1.5} depthTest={false} renderOrder={10} raycast={noRaycast} />
      <Line points={tick(b)} color={LINE_COLOR} lineWidth={1.5} depthTest={false} renderOrder={10} raycast={noRaycast} />
      <Html position={at({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 })} style={alongX ? ALONG_X : ALONG_Z} zIndexRange={[0, 0]}>
        {lengthText(length)}
      </Html>
    </>
  )
}

function Chains() {
  const { id, base } = useActiveLevel()
  const doc = useHouse((s) => s.doc)
  const chains: DimensionChain[] = useMemo(() => dimensionChains(outerFaces(doc, id)), [doc, id])
  return (
    <group position-y={base}>
      {chains.flatMap((chain) =>
        chain.segments.map((segment, i) => (
          <Segment key={`${chain.side}:${chain.row}:${i}`} segment={segment} alongX={chain.side === 'north' || chain.side === 'south'} />
        )),
      )}
    </group>
  )
}

export function DimensionsLayer() {
  const on = useDimensions((s) => s.dimensions)
  const plan = useUI((s) => s.cameraMode === 'plan')
  return on && plan ? <Chains /> : null
}
