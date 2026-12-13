// v23 (SPEC v23 D1): the site diagram in Plan, on the active level's base, when the Sun & wind switch is on. Arrows and
// their labels only: never picked.
import { Html } from '@react-three/drei'
import { Line } from '../../scene/lines/Line'
import { type CSSProperties, useMemo } from 'react'
import { FLOOR_Y } from '../../core/constants'
import { useActiveLevel } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { PLAN_TEXT } from '../rooms/planText'
import { type Arrow, siteDiagram } from './diagram'
import { useSiteDiagram } from './siteDiagramStore'

/** over the floor, so a slab or the ground never hides an arrow */
const LIFT = FLOOR_Y + 0.05
const noRaycast = () => null
const LABEL: CSSProperties = { ...PLAN_TEXT, transform: 'translate(-50%, -50%)' }

type Point3 = [number, number, number]
const at = (p: Vec2): Point3 => [p.x, LIFT, p.z]

function ArrowMark({ arrow }: { arrow: Arrow }) {
  const common = { color: arrow.color, lineWidth: 2, depthTest: false, renderOrder: 10, raycast: noRaycast }
  return (
    <>
      <Line points={[at(arrow.tail), at(arrow.tip)]} {...common} />
      <Line points={[at(arrow.barbs[0]), at(arrow.tip), at(arrow.barbs[1])]} {...common} />
      <Html position={at(arrow.labelAt)} style={LABEL} zIndexRange={[0, 0]}>
        {arrow.label}
      </Html>
    </>
  )
}

function Diagram() {
  const { base } = useActiveLevel()
  const doc = useHouse((s) => s.doc)
  const diagram = useMemo(() => siteDiagram(doc), [doc])
  return (
    // scenery: the house's shadow box leaves the arrows out (sunLight's houseBounds).
    <group position-y={base} userData={{ scenery: true }}>
      <ArrowMark arrow={diagram.north} />
      {diagram.sun.map((arrow) => (
        <ArrowMark key={`${arrow.label}:${arrow.tip.x}:${arrow.tip.z}`} arrow={arrow} />
      ))}
      {diagram.wind && <ArrowMark arrow={diagram.wind} />}
    </group>
  )
}

export function SiteDiagramLayer() {
  const on = useSiteDiagram((s) => s.diagram)
  const plan = useUI((s) => s.cameraMode === 'plan')
  return on && plan ? <Diagram /> : null
}
