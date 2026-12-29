import { useEffect, useMemo } from 'react'
import { BufferAttribute, BufferGeometry } from 'three'
import { useActiveLevel } from '../core/levels'
import { lotHalf } from '../core/lot'
import { useLook } from '../core/look'
import { useHouse } from '../core/store'
import { useSkyNow } from '../core/sunSettings'
import { useUI } from '../core/ui'
import { gridOnFloors, tooDark, useGridFloors, type GridTone } from './gridFloors'

const noRaycast = () => null

/** v56 (SPEC v56 rule 9): light lines vanish on a light floor, so there they are dark while it is day (useNight). */
const COLORS: Record<GridTone, string> = { light: '#fff8e6', dark: '#3a2f25', clear: '#fff8e6' }
/**
 * v56 (SPEC v56 rule 9): how strong the lines are. Dark ones need more: in full sun a light floor is brighter than the
 * picture can show, and a faint line on it stays as good as white.
 */
const STRENGTH: Record<GridTone, number> = { light: 0.42, dark: 0.6, clear: 0.42 }
/** The finer step's lines, against those of the wall step. */
const FINE = 0.2 / 0.42
/** after glass floors and water, which are drawn at 1 */
const CLEAR_ORDER = 2

/** Whether the lines are light on every floor: in New once it is too dark for dark ones. Classic has the same light at every hour. */
function useNight(): boolean {
  const now = useSkyNow(useHouse((s) => s.doc.site))
  return useLook() === 'new' && tooDark(now)
}

function Lines({ points, color, order, opacity }: { points: number[]; color: string; order: number; opacity: number }) {
  const geometry = useMemo(() => new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(points), 3)), [points])
  // New lines are a new geometry; the old one would stay on the GPU.
  useEffect(() => () => geometry.dispose(), [geometry])
  return (
    <lineSegments geometry={geometry} raycast={noRaycast} renderOrder={order}>
      <lineBasicMaterial color={color} transparent opacity={opacity} depthWrite={false} />
    </lineSegments>
  )
}

/** Lines every `step` metres, leaving out those every `skip`; `share` of their full strength. */
function Mesh({ levelId, step, skip, share = 1 }: { levelId: string; step: number; skip?: number; share?: number }) {
  // v19: across the doc's lot.
  const hx = useHouse((s) => lotHalf(s.doc).x)
  const hz = useHouse((s) => lotHalf(s.doc).z)
  const floors = useGridFloors(levelId)
  // v56 (SPEC v56 rule 10): worked out anew only when a floor, the lot or the grid's size is another.
  const lines = useMemo(() => gridOnFloors(floors, { hx, hz, step, skip }), [floors, hx, hz, step, skip])
  const night = useNight()
  return (Object.keys(lines) as GridTone[]).map((tone) => {
    const drawn = night ? 'light' : tone
    return lines[tone].length ? <Lines key={tone} points={lines[tone]} color={COLORS[drawn]} order={tone === 'clear' ? CLEAR_ORDER : 0} opacity={share * STRENGTH[drawn]} /> : null
  })
}

/**
 * The build grid, on every floor of the storey in view and across the lot beside them (v56, SPEC v56 rule 8). It stands at
 * the storey's height at once, as its floors do: gliding there with the camera, it would come up through them.
 */
export function Grid() {
  // The lines follow the wall step. The floor and roof tools snap to the points step, so show that
  // too while they are in hand, where it is finer (SPEC v9 Q16).
  const sizes = useUI((s) => s.gridSizes)
  const showFine = useUI((s) => s.tool === 'floor' || s.tool === 'roof') && sizes.shape < sizes.wall
  const { id, base } = useActiveLevel()
  return (
    <group position-y={base}>
      <Mesh levelId={id} step={sizes.wall} />
      {showFine ? <Mesh levelId={id} step={sizes.shape} skip={sizes.wall} share={FINE} /> : null}
    </group>
  )
}
