// What the handles are made of: the drawing with its dark rim, and the invisible box that takes the pointer.
import type { ThreeEvent } from '@react-three/fiber'
import type { Ref } from 'react'
import { Mesh, Vector3, type Intersection, type Object3D, type Raycaster } from 'three'
import { HANDLE_RIM_COLOR, HANDLE_RIM_OPACITY } from './handleLook'
import type { HandleEvents } from './handleSession'

type Triple = [x: number, y: number, z: number]

/** One solid of a drawing, in the handle's own units (1 = ARROW_PX on screen); rods and cones lie along +y until turned. */
export type HandlePiece = { at: Triple; turn?: Triple } & (
  | { solid: 'box'; size: Triple }
  | { solid: 'rod' | 'cone'; radius: number; length: number }
  /** a bent rod, a part of a ring round +z, `sweep` radians from +x on */
  | { solid: 'arc'; radius: number; tube: number; sweep: number }
)

/** how far the dark rim stands out around a drawing, in its own units */
const RIM = 0.06

function Solid({ piece, grow }: { piece: HandlePiece; grow: number }) {
  if (piece.solid === 'box') return <boxGeometry args={[piece.size[0] + 2 * grow, piece.size[1] + 2 * grow, piece.size[2] + 2 * grow]} />
  if (piece.solid === 'arc') return <torusGeometry args={[piece.radius, piece.tube + grow, 10, 28, piece.sweep]} />
  if (piece.solid === 'rod') return <cylinderGeometry args={[piece.radius + grow, piece.radius + grow, piece.length, 12]} />
  return <coneGeometry args={[piece.radius + grow * 1.5, piece.length + grow * 2.5, 16]} />
}

/** The drawing: its rim first, the same a little larger and dark, so a white handle reads on pale plaster. */
export function HandleDrawing({ pieces, color }: { pieces: readonly HandlePiece[]; color: string }) {
  return [true, false].map((rim) =>
    pieces.map((piece, i) => (
      <mesh key={`${rim ? 'rim' : 'face'}-${i}`} position={piece.at} rotation={piece.turn ?? [0, 0, 0]} renderOrder={rim ? 10 : 11} raycast={() => null}>
        <Solid piece={piece} grow={rim ? RIM : 0} />
        <meshBasicMaterial color={rim ? HANDLE_RIM_COLOR : color} transparent opacity={rim ? HANDLE_RIM_OPACITY : 1} depthTest={false} depthWrite={false} />
      </mesh>
    )),
  )
}

const centre = new Vector3()

/** Whether an object is drawn: neither it nor anything it hangs from is hidden. */
function isShown(object: Object3D | null): boolean {
  return object === null || (object.visible && isShown(object.parent))
}

/**
 * Handles are drawn over everything, so they are picked before everything; among them the nearest centre wins. One left
 * out of its crowd (handleCrowd) is not caught either: three.js casts rays at what is hidden as well.
 */
function raycastFirst(this: Mesh, raycaster: Raycaster, intersects: Intersection[]): void {
  if (!isShown(this)) return
  const own: Intersection[] = []
  Mesh.prototype.raycast.call(this, raycaster, own)
  if (!own.length) return
  const miss = raycaster.ray.distanceToPoint(this.getWorldPosition(centre))
  intersects.push({ ...own[0], distance: miss / 1000 })
}

interface HandleCatchProps {
  ref?: Ref<Mesh>
  /** the mesh is named `arrow:${name}` */
  name: string
  /** the undo step's name, for screen readers */
  label: string
  /** how far up the handle's own +y its middle is */
  height: number
  size: Triple
  events: HandleEvents
  onHover: (over: boolean) => void
}

export function HandleCatch({ ref, name, label, height, size, events, onHover }: HandleCatchProps) {
  return (
    <mesh
      ref={ref}
      name={`arrow:${name}`}
      position-y={height}
      raycast={raycastFirst}
      {...events}
      onPointerOver={(event) => {
        event.stopPropagation()
        onHover(true)
      }}
      onPointerOut={() => onHover(false)}
      // The release is the handle's too: the ground behind must not hear it.
      onPointerUp={(event) => event.stopPropagation()}
      // Otherwise the ground behind hears the click and drops the selection.
      onClick={(event: ThreeEvent<MouseEvent>) => event.stopPropagation()}
      userData={{ label }}
    >
      <boxGeometry args={size} />
      <meshBasicMaterial transparent opacity={0} depthTest={false} depthWrite={false} />
    </mesh>
  )
}
