import { Html } from '@react-three/drei'
import { Line } from '../lines/Line'
import { useMemo } from 'react'
import { useHouse } from '../../core/store'
import type { ElevationSide } from '../../core/ui'
import { elevationMarks, type HouseBox } from './framing'

const MARK_COLOR = '#3a3632'
const noRaycast = () => null
// Over the house, as an elevation drawing's level lines are.
const ON_TOP = 10
const LABEL_STYLE = {
  // Right-aligned to the house's left face, a little above the line.
  transform: 'translate(calc(-100% - 4px), calc(-100% - 2px))',
  color: MARK_COLOR,
  font: '600 12px/1 system-ui, sans-serif',
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
  userSelect: 'none',
} as const

/**
 * Elevation's marks (SPEC v14 rule 8): a thin line at each level's floor across the house, with its height at the
 * left end, and the ground as a slightly thicker line across the whole frame. Drawn only by the Elevation rig.
 */
export function ElevationMarks({ box, side }: { box: HouseBox; side: ElevationSide }) {
  const doc = useHouse((s) => s.doc)
  const marks = useMemo(() => elevationMarks(doc, box, side), [doc, box, side])
  // The labels are page elements; the app's test renders this in node, which has no page.
  const labels = typeof document !== 'undefined'
  return (
    <group name="elevation-marks">
      <Line
        points={[marks.ground.from, marks.ground.to]}
        color={MARK_COLOR}
        lineWidth={2}
        depthTest={false}
        renderOrder={ON_TOP}
        raycast={noRaycast}
      />
      {marks.levels.map((level, index) => (
        <group key={index}>
          <Line points={[level.from, level.to]} color={MARK_COLOR} lineWidth={1} depthTest={false} renderOrder={ON_TOP} raycast={noRaycast} />
          {labels ? (
            <Html position={level.labelAt} style={LABEL_STYLE} zIndexRange={[5, 0]}>
              {level.label}
            </Html>
          ) : null}
        </group>
      ))}
    </group>
  )
}
