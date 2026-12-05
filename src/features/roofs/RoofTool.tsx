// The roof tool: click to place nodes at wall-top height, Enter or a click on the first node closes the shape.
import { Line } from '@react-three/drei'
import { useEffect, useMemo } from 'react'
import { DoubleSide, MeshBasicMaterial } from 'three'
import { COLOR_INVALID, COLOR_POP, WALL_HEIGHT } from '../../core/constants'
import { useHouse } from '../../core/store'
import { useToolKey } from '../../core/toolKeys'
import type { Vec2 } from '../../core/types'
import { useUI } from '../../core/ui'
import { useGroundPointer } from '../../scene/groundPointer'
import { addNode, closesShape, closingError, onFirstNode, sameSpot, snapRoofPoint, wallSnapTargets } from './draft'
import { gableRoofGeometry, outlineFillGeometry } from './roofGeometry'
import { ghostRoofMaterials } from './roofMaterials'
import { useRoofDraft } from './roofDraft'

/** A left click that travelled further than this was a drag, not a placement. */
const CLICK_SLOP_PX = 4
const NODE_RADIUS = 0.11
const GUIDE_COLOR = '#5c4d3e'
const FILL_OPACITY = 0.22
const noRaycast = () => null

const up = (p: Vec2, y = WALL_HEIGHT): [number, number, number] => [p.x, y, p.z]

/** Closes the drafted outline into a roof, or says why it cannot. Returns whether it closed. */
function closeRoof(): boolean {
  const draft = useRoofDraft.getState()
  const { roofStyle, roofPitchDeg, roofRidgeAlongFirstEdge, roofSettings, toast } = useUI.getState()
  const problem = closingError(draft.nodes, roofStyle)
  if (problem) {
    toast(problem)
    return false
  }
  const id = crypto.randomUUID()
  const nodes = draft.nodes.map((p) => ({ x: p.x, z: p.z }))
  useHouse.getState().commit('Add roof', (house) => {
    house.roofs[id] = {
      id,
      nodes,
      bulges: nodes.map(() => 0),
      style: roofStyle,
      pitchDeg: roofPitchDeg,
      ridgeAlongFirstEdge: roofRidgeAlongFirstEdge,
      ...roofSettings,
    }
  })
  draft.setNodes([])
  return true
}

/** Mounted only while the roof tool is active, so a tool change drops the draft. */
export function RoofTool() {
  const nodes = useRoofDraft((s) => s.nodes)
  const cursor = useRoofDraft((s) => s.cursor)
  const style = useUI((s) => s.roofStyle)
  const pitch = useUI((s) => s.roofPitchDeg)
  const ridgeAlongFirstEdge = useUI((s) => s.roofRidgeAlongFirstEdge)

  useGroundPointer(WALL_HEIGHT, {
    onMove: (point) => {
      // Only a change of grid spot is worth a render; the pointer moves far more often than that.
      const next = snapRoofPoint(point, wallSnapTargets(useHouse.getState().doc))
      const { cursor: current, setCursor } = useRoofDraft.getState()
      if (!current || !sameSpot(current, next)) setCursor(next)
    },
    onClick: (point, event) => {
      if (event.delta > CLICK_SLOP_PX) return
      const draft = useRoofDraft.getState()
      // Judged after snapping, so a click near the first node closes it the way the grid would place it.
      const snapped = snapRoofPoint(point, wallSnapTargets(useHouse.getState().doc))
      if (closesShape(draft.nodes, snapped)) return void closeRoof()
      if (onFirstNode(draft.nodes, snapped)) return
      draft.setNodes(addNode(draft.nodes, snapped))
    },
  })

  useToolKey('Escape', () => {
    const { nodes: current, setNodes } = useRoofDraft.getState()
    if (current.length === 0) return false
    setNodes([])
    return true
  })
  useToolKey('Enter', () => {
    if (useRoofDraft.getState().nodes.length < 3) return false
    closeRoof()
    return true
  })
  useToolKey('Backspace', () => {
    const { nodes: current, setNodes } = useRoofDraft.getState()
    if (current.length === 0) return false
    setNodes(current.slice(0, -1))
    return true
  })
  useToolKey('R', () => {
    useUI.getState().toggleRoofRidge()
    return true
  })

  useEffect(
    () => () => {
      useRoofDraft.getState().setNodes([])
      useRoofDraft.getState().setCursor(null)
    },
    [],
  )

  // Closing now would be invalid: everything turns red, as the floor tool does.
  const problem = nodes.length >= 3 ? closingError(nodes, style) : null
  const colour = problem ? COLOR_INVALID : COLOR_POP
  const fill = useMemo(() => (nodes.length >= 3 ? outlineFillGeometry(nodes) : null), [nodes])
  useEffect(() => () => fill?.dispose(), [fill])
  const ghost = useMemo(
    () => (style === 'gable' && nodes.length === 4 && !problem ? gableRoofGeometry(nodes, pitch, ridgeAlongFirstEdge) : null),
    [style, nodes, problem, pitch, ridgeAlongFirstEdge],
  )
  useEffect(() => () => ghost?.dispose(), [ghost])
  const ghostMaterials = ghostRoofMaterials()
  const fillMaterial = useMemo(
    () => new MeshBasicMaterial({ color: colour, transparent: true, opacity: FILL_OPACITY, depthWrite: false, side: DoubleSide }),
    [colour],
  )
  useEffect(() => () => fillMaterial.dispose(), [fillMaterial])

  // The rubber band runs from the last node to the cursor; guides drop from each point to the ground.
  // Line points are memoised: drei rebuilds a line's geometry whenever its points array changes.
  const points = useMemo(() => (cursor ? [...nodes, cursor] : nodes), [nodes, cursor])
  const path = useMemo(() => points.map((p) => up(p)), [points])
  const guides = useMemo(() => points.map((p) => [up(p, 0), up(p)] as [[number, number, number], [number, number, number]]), [points])
  return (
    <group>
      {fill ? <mesh geometry={fill} material={fillMaterial} raycast={noRaycast} /> : null}
      {ghost ? <mesh geometry={ghost} material={[ghostMaterials.slope, ghostMaterials.ends]} raycast={noRaycast} /> : null}
      {path.length > 1 ? <Line points={path} color={colour} lineWidth={2} raycast={noRaycast} /> : null}
      {guides.map((guide, i) => (
        <Line
          key={i}
          points={guide}
          color={GUIDE_COLOR}
          lineWidth={1}
          transparent
          opacity={0.35}
          raycast={noRaycast}
        />
      ))}
      {nodes.map((p, i) => (
        <mesh key={i} position={up(p)} renderOrder={1} raycast={noRaycast}>
          <sphereGeometry args={[NODE_RADIUS, 16, 12]} />
          <meshBasicMaterial color={colour} depthTest={false} />
        </mesh>
      ))}
      {cursor ? (
        <mesh position={up(cursor)} renderOrder={1} raycast={noRaycast}>
          <sphereGeometry args={[NODE_RADIUS, 16, 12]} />
          <meshBasicMaterial color={colour} depthTest={false} transparent opacity={0.6} />
        </mesh>
      ) : null}
    </group>
  )
}
