// v36 (SPEC v36 rule 13): the cell editor's 3D view, on its own canvas: the cell's box as edges, a sample of the face,
// the repeat faded round the cell, and the parts, selected by click and moved, turned and sized with the gizmo.
import { Edges, OrbitControls, TransformControls } from '@react-three/drei'
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { BoxGeometry, Color, DoubleSide, EdgesGeometry, FrontSide, Matrix4, type BufferGeometry, type InstancedMesh, type Mesh } from 'three'
import { COLOR_POP } from '../../../core/constants'
import { resolveColor } from '../../../core/finishes'
import { useHouse } from '../../../core/store'
import type { CellPart, ColorRef, FacadeCell, FacadePattern } from '../../../core/types'
import type { CellEditorTarget } from '../editorStore'
import { editCell, patternAt, setPart, type PartPatch } from './cellEdit'
import { faceSize, frameCamera, orbit, partMatrix, repeatSpots, sheetTexture, unitGeometry } from './editorGeometry'
import { GIZMO_LABELS, select, SNAP_MOVE, SNAP_TURN, useEditorView, type Gizmo } from './editorView'
import { OutlineDraw, OutlineHandles } from './OutlineDraw'

const DEG = Math.PI / 180
const noRaycast = () => null
/** the cell's box */
const BOX_EDGE = '#5c4d3e'
const BACKGROUND = '#efe7d8'
/** how far the faded repeat's colours are taken toward the background */
const REPEAT_FADE = 0.62
/** the sample face, a little faded too, so the cell's parts stand out on it */
const FACE_FADE = 0.35
/** px a press may travel and still be a click */
const CLICK_SLOP = 3

/** A part's solid, built again only when its kind or outline changes. */
function usePartGeometry(part: CellPart): BufferGeometry {
  const outline = part.kind === 'prism' ? JSON.stringify(part.outline ?? []) : ''
  const geometry = useMemo(() => unitGeometry(part.kind, outline ? JSON.parse(outline) : undefined), [part.kind, outline])
  useEffect(() => () => geometry.dispose(), [geometry])
  return geometry
}

/** A sheet's see-through pattern (panel holes, mesh weave); none for a solid part. */
function useSheetTexture(part: CellPart) {
  const { kind, sx, sy } = part
  const holes = part.kind === 'panel' ? part.holes : undefined
  const [shape, pitch, open] = [holes?.shape, holes?.pitch, holes?.open]
  const texture = useMemo(
    () => sheetTexture(kind, sx, sy, shape && pitch !== undefined && open !== undefined ? { shape, pitch, open } : undefined),
    [kind, sx, sy, shape, pitch, open],
  )
  useEffect(() => () => texture?.dispose(), [texture])
  return texture
}

/**
 * A part's look: its material's colour, flat; glass see-through, a sheet cut by its pattern. Faded (the repeat), the
 * colour is taken toward the background rather than made see-through, so overlapping copies do not pile up.
 */
function PartMaterial({ part, faded = false }: { part: CellPart; faded?: boolean }) {
  const texture = useSheetTexture(part)
  const glass = part.material.kind === 'glass'
  const metal = part.material.kind === 'aluminium' || part.material.kind === 'corten'
  const shown = glass ? 0.3 : 1
  const color = resolveColor(part.material.color)
  return (
    <meshStandardMaterial
      key={texture ? 'sheet' : 'solid'}
      color={faded ? new Color(color).lerp(new Color(BACKGROUND), REPEAT_FADE) : color}
      roughness={glass ? 0.1 : 0.8}
      metalness={metal ? 0.2 : 0}
      transparent={shown < 1}
      opacity={shown}
      depthWrite={shown >= 1}
      alphaMap={texture ?? undefined}
      alphaTest={texture ? 0.5 : 0}
      side={texture ? DoubleSide : FrontSide}
    />
  )
}

/** Puts a part's transform on its mesh. */
function placeMesh(mesh: Mesh, part: CellPart): void {
  mesh.position.set(part.x, part.y, part.z)
  mesh.rotation.set(part.pitch * DEG, part.yaw * DEG, part.roll * DEG)
  mesh.scale.set(part.sx, part.sy, part.sz)
}

/** What the gizmo's release writes: the moved centre, the turned angles or the new sizes. */
function gizmoPatch(mesh: Mesh, gizmo: Gizmo): PartPatch {
  if (gizmo === 'translate') return { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z }
  if (gizmo === 'rotate') return { pitch: mesh.rotation.x / DEG, yaw: mesh.rotation.y / DEG, roll: mesh.rotation.z / DEG }
  return { sx: Math.abs(mesh.scale.x), sy: Math.abs(mesh.scale.y), sz: Math.abs(mesh.scale.z) }
}

interface PartProps {
  target: CellEditorTarget
  part: CellPart
  index: number
  gizmoRef: RefObject<{ axis: string | null } | null>
}

/** What the editor uses of three-stdlib's TransformControls (its axis is private in the typings). */
interface GizmoControls {
  axis: string | null
  domElement: HTMLElement | null
  connect: (element: HTMLElement) => void
  dispose: () => void
}

/**
 * drei's gizmo on a part's mesh, let go of when it goes: drei never disposes it (its listeners on the canvas and the
 * page would stay), and a drag cut short by a Delete or an undo would leave the camera held.
 */
function PartGizmo({ mesh, gizmoRef, onRelease }: { mesh: Mesh; gizmoRef: PartProps['gizmoRef']; onRelease: () => void }) {
  const gizmo = useEditorView((s) => s.gizmo)
  const snap = useEditorView((s) => s.snap)
  const get = useThree((s) => s.get)
  const [controls, setControls] = useState<GizmoControls | null>(null)
  const hold = useCallback(
    (one: unknown) => {
      const held = one as GizmoControls | null
      gizmoRef.current = held
      setControls(held)
    },
    [gizmoRef],
  )
  useEffect(() => {
    if (!controls) return
    // Listening again after a cleanup that was not the last (React's strict mode runs effects twice); adding a listener
    // it already has adds nothing.
    if (controls.domElement) controls.connect(controls.domElement)
    return () => {
      controls.dispose()
      orbit(get, true)
    }
  }, [controls, get])
  return (
    <TransformControls
      ref={hold}
      object={mesh}
      mode={gizmo}
      size={0.8}
      translationSnap={snap ? SNAP_MOVE : null}
      rotationSnap={snap ? SNAP_TURN * DEG : null}
      scaleSnap={snap ? SNAP_MOVE : null}
      onMouseUp={onRelease}
    />
  )
}

function EditPart({ target, part, index, gizmoRef }: PartProps) {
  const geometry = usePartGeometry(part)
  const selected = useEditorView((s) => s.selected === index)
  const drawing = useEditorView((s) => s.drawing !== null)
  const gizmo = useEditorView((s) => s.gizmo)
  const [mesh, setMesh] = useState<Mesh | null>(null)
  const release = () => {
    if (!mesh) return
    editCell(target, `Cell: ${GIZMO_LABELS[gizmo].toLowerCase()}`, (cell) => setPart(cell, index, gizmoPatch(mesh, gizmo)))
    // The doc's rounded numbers back on the mesh, also when the release changed nothing.
    const now = patternAt(useHouse.getState().doc, target)?.cell.parts[index]
    if (now) placeMesh(mesh, now)
  }
  return (
    <>
      <mesh
        ref={setMesh}
        geometry={geometry}
        position={[part.x, part.y, part.z]}
        rotation={[part.pitch * DEG, part.yaw * DEG, part.roll * DEG]}
        scale={[part.sx, part.sy, part.sz]}
        onClick={(event: ThreeEvent<MouseEvent>) => {
          // While an outline is drawn the grid in front takes the click; a press that dragged (the gizmo, the camera)
          // is no click, even when R3F calls it one because it ended on a part it began on.
          if (drawing || event.delta > CLICK_SLOP) return
          event.stopPropagation()
          select(index)
        }}
      >
        <PartMaterial part={part} />
        {/* Drawn over everything, so a part inside another still shows when selected. */}
        {selected ? <Edges color={COLOR_POP} lineWidth={2} threshold={20} depthTest={false} renderOrder={2} /> : null}
      </mesh>
      {selected && mesh && !drawing ? <PartGizmo mesh={mesh} gizmoRef={gizmoRef} onRelease={release} /> : null}
    </>
  )
}

/** One part of the faded repeat: every copy round the cell, in one instanced draw, letting clicks through. */
function RepeatPart({ part, spots }: { part: CellPart; spots: [number, number][] }) {
  const geometry = usePartGeometry(part)
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const mesh = ref.current
    if (!mesh) return
    const own = partMatrix(part)
    const at = new Matrix4()
    spots.forEach(([x, y], i) => mesh.setMatrixAt(i, at.makeTranslation(x, y, 0).multiply(own)))
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [part, spots, geometry])
  if (spots.length === 0) return null
  return (
    <instancedMesh key={`${spots.length}-${geometry.uuid}`} ref={ref} args={[geometry, undefined, spots.length]} raycast={noRaycast}>
      <PartMaterial part={part} faded />
    </instancedMesh>
  )
}

function Repeat({ pattern }: { pattern: FacadePattern }) {
  const { cell, jointX, jointY, rowOffset, colOffset } = pattern
  const spots = useMemo(() => repeatSpots({ cell, jointX, jointY, rowOffset, colOffset }), [cell, jointX, jointY, rowOffset, colOffset])
  return cell.parts.map((part, index) => <RepeatPart key={index} part={part} spots={spots} />)
}

/** The wall's face behind the cell, in its finish's colour. */
function SampleFace({ pattern, color }: { pattern: FacadePattern; color: ColorRef }) {
  const [w, h] = faceSize(pattern)
  return (
    <mesh position={[0, 0, -0.001]} raycast={noRaycast}>
      <planeGeometry args={[w, h]} />
      <meshStandardMaterial color={new Color(resolveColor(color)).lerp(new Color(BACKGROUND), FACE_FADE)} roughness={0.95} />
    </mesh>
  )
}

/** The cell's box as edges, standing on the face (z 0 to its depth). */
function CellBox({ cell }: { cell: FacadeCell }) {
  const edges = useMemo(() => new EdgesGeometry(new BoxGeometry(cell.w, cell.h, cell.d)), [cell.w, cell.h, cell.d])
  useEffect(() => () => edges.dispose(), [edges])
  return (
    <lineSegments geometry={edges} position={[0, 0, cell.d / 2]} raycast={noRaycast}>
      <lineBasicMaterial color={BOX_EDGE} />
    </lineSegments>
  )
}

function Scene({ target, pattern, face, gizmoRef }: { target: CellEditorTarget; pattern: FacadePattern; face: ColorRef | null; gizmoRef: PartProps['gizmoRef'] }) {
  const showRepeat = useEditorView((s) => s.showRepeat)
  const drawing = useEditorView((s) => s.drawing !== null)
  const selected = useEditorView((s) => s.selected)
  const { cell } = pattern
  const prism = selected !== null && cell.parts[selected]?.kind === 'prism' ? cell.parts[selected] : null
  return (
    <>
      <color attach="background" args={[BACKGROUND]} />
      <hemisphereLight args={['#fffaf0', '#8a7f70', 1.2]} />
      <directionalLight position={[-1.5, 2.5, 4]} intensity={1.5} />
      {face ? <SampleFace pattern={pattern} color={face} /> : null}
      <CellBox cell={cell} />
      {showRepeat ? <Repeat pattern={pattern} /> : null}
      {cell.parts.map((part, index) => (
        <EditPart key={index} target={target} part={part} index={index} gizmoRef={gizmoRef} />
      ))}
      {drawing ? <OutlineDraw cell={cell} /> : null}
      {!drawing && prism && selected !== null ? <OutlineHandles target={target} part={prism} index={selected} /> : null}
      <OrbitControls makeDefault target={[0, 0, cell.d / 2]} />
    </>
  )
}

/**
 * The editor's own canvas (WebGL: a small scene, drei's gizmo and edges are WebGL materials, and it lives only while the
 * editor is open). A click on nothing lets the part go, unless it was on the gizmo.
 */
export function EditorCanvas({ target, pattern, face }: { target: CellEditorTarget; pattern: FacadePattern; face: ColorRef | null }) {
  const gizmoRef = useRef<{ axis: string | null } | null>(null)
  const [camera] = useState(() => frameCamera(pattern.cell))
  return (
    <Canvas
      className="cell-editor-canvas"
      dpr={[1, 2]}
      camera={camera}
      gl={{ antialias: true }}
      onPointerMissed={() => {
        if (gizmoRef.current?.axis || useEditorView.getState().drawing) return
        select(null)
      }}
    >
      <Scene target={target} pattern={pattern} face={face} gizmoRef={gizmoRef} />
    </Canvas>
  )
}
