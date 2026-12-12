// The saved shapes. A solid is drawn in its finish; a cut draws nothing in normal use and shows as a faint
// ghost while it is selected or the shape tool is out (SPEC v10 Q10). Under the select tool a click selects one,
// and a press on one selected alone in build mode moves it (Q11); the brush paints a solid as one part (Q21).
// Under other tools they neither react nor block. Levels above the active one are hidden; those below answer
// the select tool and the brush, as columns do.
import type { ThreeEvent } from '@react-three/fiber'
import { memo, useEffect, useMemo } from 'react'
import { EdgesGeometry, LineBasicMaterial, Mesh, MeshBasicMaterial, Plane, Vector3 } from 'three'
import { useLevelPlace } from '../../core/levels'
import { pickData } from '../../core/pick'
import { useIsHidden } from '../../core/visibility'
import { useHouse } from '../../core/store'
import { useView } from '../../core/view'
import type { FreeShape } from '../../core/types'
import { isEditing, useUI } from '../../core/ui'
import { refParams } from '../../scene/refMode'
import { wallMaterial } from '../walls/materials'
import { useCutFailed } from './cut/cutStore'
import { shapeCutKey } from './cut/targets'
import { CUT_FAILED_EDGE, useCutGeometry } from './cut/useCut'
import { shapeLocalGeometry, shapePose, type ShapeSolid } from './geometry'
import { beginShapeMove, endShapeDrag, moveShapeTo, pastClickSlop, useShapeDrag } from './shapeDrag'
import { eventSnapRadius } from '../snapping'
import { displayGeometry } from './join/solidDraw'
import { useJoinFailed, useJoinState } from './join/joinStore'
import { keyOf, unionGroups } from './join/joins'
import { clickSlop } from '../../core/pointer'

const noRaycast = () => null
/** a cut's ghost outlines only its real edges, not a curve's facets */
const GHOST_EDGE_ANGLE_DEG = 20
const ghostMaterial = new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.15, depthWrite: false })
const ghostEdgeMaterial = new LineBasicMaterial({ color: '#ffffff' })

/** Re-levelled to the press's height on every move, so the grip stays where it was taken. */
const gripPlane = new Plane(new Vector3(0, 1, 0), 0)
const hit = new Vector3()


/** Everything the solid is built from, as a key: a move or a turn leaves it, so the solid is not built again for them. */
const solidKey = ({ kind, mode, size, outline }: FreeShape) => JSON.stringify({ kind, mode, size, outline })

/** `joined`: the shape is a member of a union that draws in its place (JoinMeshes), so it draws and picks nothing. */
function ShapeMesh({ shape, joined }: { shape: FreeShape; joined: boolean }) {
  const place = useLevelPlace(shape.levelId)
  // While a drag or a handle changes it, the shape is drawn as the drag has it.
  const live = useShapeDrag((s) => (s.drag?.id === shape.id ? s.drag.shape : shape))
  // An attached shape follows its wall, and every shape its level's base: the pose is read from the whole doc.
  const doc = useHouse((s) => s.doc)
  const selected = useUI((s) => s.selected.some((one) => one.kind === 'shape' && one.id === shape.id))
  // Only a shape selected on its own moves by its body, and only in build mode (SPEC v10 Q11).
  const movable = useUI((s) => s.selection?.kind === 'shape' && s.selection.id === shape.id && !isEditing(s))
  const tool = useUI((s) => s.tool)
  const viewing = useUI((s) => s.viewing !== null)
  const selecting = tool === 'select' && place.relation !== 'above'
  const painting = tool === 'paint' && place.relation !== 'above'
  // The measure tool reads its own rays against a solid (SPEC v14 rule 12; a cut's ghost is no surface); clicks stay the select tool's.
  const measuring = tool === 'measure' && place.relation !== 'above' && live.mode === 'solid'

  // A join whose union could not be made draws its members apart, each with the red edge.
  const apart = useJoinFailed(keyOf(shape))
  const pose = useMemo(() => shapePose(doc, live), [doc, live])
  const key = solidKey(live)
  const solid = useMemo(() => shapeLocalGeometry(JSON.parse(key) as ShapeSolid), [key])
  const drawn = useMemo(() => displayGeometry(solid), [solid])
  const edges = useMemo(() => (live.mode === 'cut' || apart ? new EdgesGeometry(solid, GHOST_EDGE_ANGLE_DEG) : null), [solid, live.mode, apart])
  useEffect(() => () => solid.dispose(), [solid])
  useEffect(() => () => drawn.dispose(), [drawn])
  useEffect(() => () => edges?.dispose(), [edges])
  const carved = useCutGeometry(joined ? null : shapeCutKey(live), drawn, pose)
  const failed = useCutFailed(shape.id)
  // v14: hidden itself, or with the wall it hangs on: nothing drawn, not even a cut's ghost. A cut still cuts.
  const hidden = useIsHidden('shape', shape)

  const cut = live.mode === 'cut'
  // View mode and reference pictures never show a cut (SPEC v10 Q10).
  const ghostShown = cut && (selected || tool === 'shape') && !viewing && !refParams()
  if (place.relation === 'above' || hidden || joined || (cut && !ghostShown)) return null

  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > clickSlop()) return
    event.stopPropagation()
    useUI.getState().setSelection({ kind: 'shape', id: shape.id })
  }
  const press = (event: ThreeEvent<PointerEvent>) => {
    // An attached shape slides along its wall, which is builder 3's to add: until then its body does nothing.
    if (event.button !== 0 || !movable || shape.attach) return
    event.stopPropagation()
    beginShapeMove(shape, event)
  }
  const move = (event: ThreeEvent<PointerEvent>) => {
    const { drag } = useShapeDrag.getState()
    // Checked before stopPropagation: an arrow's drag passing over the body must reach the arrow.
    if (!drag || drag.kind !== 'move' || drag.id !== shape.id || !drag.grip) return
    event.stopPropagation()
    // The button is no longer down (the release went unseen), or the house changed under the drag: give it up.
    if (!(event.buttons & 1) || useHouse.getState().doc !== drag.doc) return endShapeDrag(false)
    if (!pastClickSlop(drag, event)) return
    // The point under the pointer at the press's height: a shape pressed high does not jump to the floor behind it.
    gripPlane.constant = -drag.grip.y
    if (!event.ray.intersectPlane(gripPlane, hit)) return
    const at = { x: hit.x, z: hit.z }
    // SPEC v11 rule 1: the moved shape catches faces and corners, unless Ctrl says no.
    moveShapeTo(at, { radius: eventSnapRadius(event, at, drag.grip.y), ctrlKey: event.nativeEvent.ctrlKey })
  }
  const selection = { kind: 'shape', id: shape.id } as const
  return (
    <group matrix={pose} matrixAutoUpdate={false}>
      <mesh
        geometry={carved}
        material={cut ? ghostMaterial : wallMaterial(live.finish)}
        castShadow={!cut}
        receiveShadow={!cut}
        // Mesh.prototype.raycast is the default; the no-op keeps the shape out of other tools' picks.
        raycast={selecting || painting || measuring ? Mesh.prototype.raycast : noRaycast}
        // A solid is one paintable part; a cut's finish is kept but never shown, so it has none.
        userData={pickData(cut ? { selection } : { selection, part: 'body' })}
        onClick={selecting ? select : undefined}
        onPointerDown={selecting ? press : undefined}
        onPointerMove={selecting ? move : undefined}
      />
      {edges ? <lineSegments geometry={edges} material={failed || apart ? CUT_FAILED_EDGE : ghostEdgeMaterial} raycast={noRaycast} /> : null}
    </group>
  )
}

// Compared by value: every commit clones the whole doc, so identities always change.
const MemoShapeMesh = memo(ShapeMesh, (before, after) => before.joined === after.joined && JSON.stringify(before.shape) === JSON.stringify(after.shape))

export function ShapeMeshes() {
  const shapes = useView((v) => v.shapes)
  // The members of every join whose union is drawn (the library is in and the union could be made).
  const ready = useJoinState((s) => s.ready)
  const failed = useJoinState((s) => s.failed)
  const unioned = useMemo(() => {
    const ids = new Set<string>()
    if (ready) for (const [join, members] of unionGroups(shapes)) if (!failed[join]) for (const shape of members) ids.add(shape.id)
    return ids
  }, [shapes, ready, failed])
  return Object.values(shapes).map((shape) => <MemoShapeMesh key={shape.id} shape={shape} joined={unioned.has(shape.id)} />)
}
