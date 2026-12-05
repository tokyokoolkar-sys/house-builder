import type { ThreeEvent } from '@react-three/fiber'
import { memo, useMemo } from 'react'
import { useHouse } from '../../core/store'
import type { Id, Opening, Wall, WallColor } from '../../core/types'
import { useUI } from '../../core/ui'
import { useBendStore } from './bendStore'
import { useWallCutHeight } from './cutStore'
import { wallJoins, type WallEnd } from './joins'
import { wallMaterial } from './materials'
import { WallBody } from './WallBody'
import { wallHit } from './wallMath'
import { emitWallClick, emitWallMove } from './wallPointer'

/** A left press that travelled further than this was a drag, not a click. */
const CLICK_SLOP_PX = 4
const NO_OPENINGS: Opening[] = []

interface WallMeshProps {
  wall: Wall
  openings: Opening[]
  ends: [WallEnd, WallEnd]
}

function WallMesh({ wall, openings, ends }: WallMeshProps) {
  const cutHeight = useWallCutHeight(wall.id)
  const bending = useBendStore((s) => s.bending === wall.id)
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

  return (
    <group
      // Hidden, never unmounted, while its bent preview stands in for it.
      visible={!bending}
      onClick={selecting ? select : pointing ? pick : undefined}
      onPointerMove={pointing ? hover : undefined}
      onPointerOut={pointing ? () => emitWallMove(null) : undefined}
    >
      <WallBody
        wall={wall}
        openings={openings}
        cutHeight={cutHeight}
        ends={ends}
        materialFor={(color: WallColor) => wallMaterial(color, selected)}
        shadows
      />
    </group>
  )
}

// Compared by value: every commit clones the whole doc, so identities always change.
const MemoWallMesh = memo(WallMesh, (before, after) => JSON.stringify(before) === JSON.stringify(after))

export function WallMeshes() {
  const walls = useHouse((s) => s.doc.walls)
  const openings = useHouse((s) => s.doc.openings)
  const ends = useMemo(() => wallJoins(Object.values(walls)), [walls])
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
