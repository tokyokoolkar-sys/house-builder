// Every opening in the house, with its select-tool pointer handling and its drag.
import type { ThreeEvent } from '@react-three/fiber'
import { useMemo } from 'react'
import { MeshStandardMaterial } from 'three'
import { COLOR_POP, OPENING_SIZES } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { Id, Opening, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { useWallCutHeight } from '../walls'
import { isValidPlacement, OPENING_LABELS, offsetUnderRay, rotationOf } from './placement'
import { openingParts, type PartMaterial } from './openingModel'
import { useOpeningGhost } from './ghostStore'

/** A left press that travelled further than this was a drag, not a click. */
const CLICK_SLOP_PX = 4
const SELECTED_GLOW = 0.45
const GLASS_OPACITY = 0.35

const COLORS: Record<PartMaterial, string> = {
  frame: '#f6f1e7',
  wood: '#b98a5e',
  brass: '#c9a54a',
  glass: '#cfe6ef',
}

// One material per part kind and selection state, shared by every opening.
const cache = new Map<string, MeshStandardMaterial>()
function materialFor(part: PartMaterial, selected: boolean): MeshStandardMaterial {
  const key = `${part}:${selected}`
  let material = cache.get(key)
  if (!material) {
    const glass = part === 'glass'
    material = new MeshStandardMaterial({
      color: COLORS[part],
      roughness: part === 'brass' ? 0.4 : 0.85,
      metalness: part === 'brass' ? 0.6 : 0,
      emissive: selected ? COLOR_POP : '#000000',
      emissiveIntensity: selected ? SELECTED_GLOW : 0,
      transparent: glass,
      opacity: glass ? GLASS_OPACITY : 1,
      // Glass must not hide what lies behind it from the transparent sort.
      depthWrite: !glass,
    })
    cache.set(key, material)
  }
  return material
}

/**
 * Lands the drag: one commit if the new spot is valid and different, else the
 * opening stays where it was. Either way the ghost goes.
 */
function finishMove(id: Id): void {
  const { ghost, hide } = useOpeningGhost.getState()
  hide()
  if (!ghost || ghost.movingId !== id) return
  const { doc, commit } = useHouse.getState()
  const opening = doc.openings[id]
  if (!opening || opening.offset === ghost.offset) return
  if (!isValidPlacement(doc, opening.wallId, opening.kind, ghost.offset, id)) return
  const offset = ghost.offset
  commit(`Move ${OPENING_LABELS[opening.kind].toLowerCase()}`, (draft) => {
    draft.openings[id].offset = offset
  })
}

interface OpeningMeshProps {
  opening: Opening
  wall: Wall
  selected: boolean
  selecting: boolean
}

function OpeningMesh({ opening, wall, selected, selecting }: OpeningMeshProps) {
  const { id, wallId, kind, flip, offset } = opening
  const { height, sill } = OPENING_SIZES[kind]
  const cutHeight = useWallCutHeight(wallId)
  const parts = useMemo(() => openingParts(kind, flip), [kind, flip])
  const moving = useOpeningGhost((s) => s.ghost?.movingId === id)

  // Hidden while its ghost is dragged, and when the cutaway drops the wall below its top.
  if (moving || sill + height > cutHeight) return null

  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > CLICK_SLOP_PX) return
    event.stopPropagation()
    useUI.getState().setSelection({ kind: 'opening', id })
  }

  // Pressing a selected opening starts a drag; the capture keeps moves coming when the pointer leaves the mesh.
  const pressDrag = (event: ThreeEvent<PointerEvent>) => {
    if (!selected || event.button !== 0) return
    event.stopPropagation()
    ;(event.target as Element).setPointerCapture(event.pointerId)
    useOpeningGhost.getState().show({ wallId, offset, movingId: id })
  }
  const moveDrag = (event: ThreeEvent<PointerEvent>) => {
    if (useOpeningGhost.getState().ghost?.movingId !== id) return
    event.stopPropagation()
    const next = offsetUnderRay(wall, event.ray)
    if (next !== null) useOpeningGhost.getState().show({ wallId, offset: next, movingId: id })
  }
  const releaseDrag = (event: ThreeEvent<PointerEvent>) => {
    if (useOpeningGhost.getState().ghost?.movingId !== id) return
    event.stopPropagation()
    ;(event.target as Element).releasePointerCapture(event.pointerId)
    finishMove(id)
  }

  return (
    <group position={[wall.a.x, 0, wall.a.z]} rotation-y={rotationOf(wall)}>
      <group
        position={[offset, sill + height / 2, 0]}
        onClick={selecting ? select : undefined}
        onPointerDown={selecting && selected ? pressDrag : undefined}
        onPointerMove={selecting && selected ? moveDrag : undefined}
        onPointerUp={selecting && selected ? releaseDrag : undefined}
      >
        {parts.map((part, i) => (
          <mesh
            key={i}
            position={part.position}
            material={materialFor(part.material, selected)}
            castShadow={part.castShadow}
            receiveShadow
          >
            <boxGeometry args={part.size} />
          </mesh>
        ))}
      </group>
    </group>
  )
}

export function OpeningMeshes() {
  const openings = useHouse((s) => s.doc.openings)
  const walls = useHouse((s) => s.doc.walls)
  const selection = useUI((s) => s.selection)
  const selecting = useUI((s) => s.tool === 'select')

  return Object.values(openings).map((opening) => {
    const wall = walls[opening.wallId]
    if (!wall) return null
    return (
      <OpeningMesh
        key={opening.id}
        opening={opening}
        wall={wall}
        selected={selection?.kind === 'opening' && selection.id === opening.id}
        selecting={selecting}
      />
    )
  })
}
