import type { ThreeEvent } from '@react-three/fiber'
import { memo, useMemo } from 'react'
import { WALL_THICKNESS } from '../../core/constants'
import { useHouse } from '../../core/store'
import type { Id, Opening, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { useWallCutHeight } from './cutStore'
import { wallMaterial } from './materials'
import { wallHit, wallRotationY } from './wallMath'
import { emitWallClick, emitWallMove } from './wallPointer'
import { boxesFor, faceColors, wallEnds, type EndExtensions } from './wallShape'

/** A left press that travelled further than this was a drag, not a click. */
const CLICK_SLOP_PX = 4
const NO_OPENINGS: Opening[] = []

interface WallMeshProps {
  wall: Wall
  openings: Opening[]
  ends: EndExtensions
}

function WallMesh({ wall, openings, ends }: WallMeshProps) {
  const cutHeight = useWallCutHeight(wall.id)
  const selected = useUI((s) => s.selection?.kind === 'wall' && s.selection.id === wall.id)
  const selecting = useUI((s) => s.tool === 'select')
  // Under any other tool the walls stay silent, so that drawing passes through to the ground.
  const pointing = useUI((s) => s.tool === 'opening' || s.tool === 'paint')

  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > CLICK_SLOP_PX) return
    event.stopPropagation()
    useUI.getState().setSelection({ kind: 'wall', id: wall.id })
  }
  // R3F fires pointer-outs from inside stopPropagation(), so stop first, then report.
  const hover = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation()
    emitWallMove(wallHit(wall, event.point))
  }
  const pick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation()
    emitWallClick(wallHit(wall, event.point), event)
  }

  const materials = faceColors(wall.paint).map((color) => wallMaterial(color, selected))

  return (
    <group
      position={[wall.a.x, 0, wall.a.z]}
      rotation-y={wallRotationY(wall)}
      onClick={selecting ? select : pointing ? pick : undefined}
      onPointerMove={pointing ? hover : undefined}
      onPointerOut={pointing ? () => emitWallMove(null) : undefined}
    >
      {boxesFor(wall, openings, cutHeight, ends).map(({ from, to, bottom, top }, i) => (
        <mesh key={i} position={[(from + to) / 2, (bottom + top) / 2, 0]} material={materials} castShadow receiveShadow>
          <boxGeometry args={[to - from, top - bottom, WALL_THICKNESS]} />
        </mesh>
      ))}
    </group>
  )
}

// Compared by value: every commit clones the whole doc, so identities always change.
const MemoWallMesh = memo(WallMesh, (before, after) => JSON.stringify(before) === JSON.stringify(after))

export function WallMeshes() {
  const walls = useHouse((s) => s.doc.walls)
  const openings = useHouse((s) => s.doc.openings)
  const ends = useMemo(() => wallEnds(Object.values(walls)), [walls])
  const openingsByWall = useMemo(() => {
    const byWall = new Map<Id, Opening[]>()
    for (const opening of Object.values(openings)) {
      byWall.set(opening.wallId, [...(byWall.get(opening.wallId) ?? []), opening])
    }
    return byWall
  }, [openings])

  return Object.values(walls).map((wall) => (
    <MemoWallMesh
      key={wall.id}
      wall={wall}
      openings={openingsByWall.get(wall.id) ?? NO_OPENINGS}
      ends={ends.get(wall.id)!}
    />
  ))
}
