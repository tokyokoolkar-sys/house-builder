// What the handles are made of: the drawing with its dark rim, and the invisible box that takes the pointer.
import type { ThreeEvent } from '@react-three/fiber'
import type { Ref } from 'react'
import { BoxGeometry, ConeGeometry, CylinderGeometry, Euler, Quaternion, TorusGeometry, type BufferGeometry, type Mesh } from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { HANDLE_RIM } from './handleLook'
import type { HandleEvents } from './handleSession'
import { raycastFirst } from './pickFirst'

type Triple = [x: number, y: number, z: number]

/** One solid of a drawing, in the handle's own units (1 = ARROW_PX on screen); rods and cones lie along +y until turned. */
export type HandlePiece = { at: Triple; turn?: Triple } & (
  | { solid: 'box'; size: Triple }
  /** v57: `open`: nothing of the drawing covers its ends, so the rim goes round them too */
  | { solid: 'rod'; radius: number; length: number; open?: boolean }
  | { solid: 'cone'; radius: number; length: number }
  /** a bent rod, a part of a ring round +z, `sweep` radians from +x on */
  | { solid: 'arc'; radius: number; tube: number; sweep: number }
)

/** how far the dark rim stands out around a drawing, in its own units */
const RIM = 0.06

function solid(piece: HandlePiece, grow: number): BufferGeometry {
  if (piece.solid === 'box') return new BoxGeometry(piece.size[0] + 2 * grow, piece.size[1] + 2 * grow, piece.size[2] + 2 * grow)
  if (piece.solid === 'arc') return new TorusGeometry(piece.radius, piece.tube + grow, 10, 28, piece.sweep)
  if (piece.solid === 'rod') return new CylinderGeometry(piece.radius + grow, piece.radius + grow, piece.length + (piece.open ? 2 * grow : 0), 12)
  return new ConeGeometry(piece.radius + grow * 1.5, piece.length + grow * 2.5, 16)
}

const joined = (pieces: readonly HandlePiece[], grow: number): BufferGeometry =>
  mergeGeometries(pieces.map((piece) => solid(piece, grow).applyQuaternion(new Quaternion().setFromEuler(new Euler(...(piece.turn ?? [0, 0, 0])))).translate(...piece.at)))

const shapes = new WeakMap<readonly HandlePiece[], { rim: BufferGeometry; face: BufferGeometry }>()

/**
 * A drawing's rim and its face, one shape each, made once and kept for every handle drawn so: a press on a stair shows some ten
 * handles at once, and a mesh for each of their pieces was 71 new meshes in that one frame. All pieces of a rim have one
 * colour and are drawn without depth, and so have those of a face: within one handle it cannot be seen in which order they
 * come. Where two handles overlap and one is pointed at, one now lies over the other as a whole; before, each piece went over or
 * under by its own distance.
 */
function shapesOf(pieces: readonly HandlePiece[]) {
  let made = shapes.get(pieces)
  if (!made) shapes.set(pieces, (made = { rim: joined(pieces, RIM), face: joined(pieces, 0) }))
  return made
}

/** The drawing: its rim first, the same a little larger and dark, so a white handle reads on pale plaster. `pieces` is a constant. */
export function HandleDrawing({ pieces, color }: { pieces: readonly HandlePiece[]; color: string }) {
  const { rim, face } = shapesOf(pieces)
  return (
    <>
      <mesh geometry={rim} renderOrder={10} raycast={() => null}>
        <meshBasicMaterial {...HANDLE_RIM} />
      </mesh>
      <mesh geometry={face} renderOrder={11} raycast={() => null}>
        <meshBasicMaterial color={color} transparent depthTest={false} depthWrite={false} />
      </mesh>
    </>
  )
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
