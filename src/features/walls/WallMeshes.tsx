import { Mesh } from 'three'
import type { ThreeEvent } from '@react-three/fiber'
import { memo, useMemo } from 'react'
import { SLAB_THICKNESS } from '../../core/constants'
import { bottomOf, useLevelPlace, wallTop } from '../../core/levels'
import { useHouse } from '../../core/store'
import { houseView, useView } from '../../core/view'
import type { Opening, Side, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { useBendStore } from './bendStore'
import { usePlanHanging, usePlanSectioned, useWallCutHeight } from './cutStore'
import { clearances, type Clear } from './clearance'
import { wallBands, type Band } from './joins'
import type { OpenEnd } from './footprint'
import { openCornerEnds } from '../openings/corner'
import { holesOn } from '../openings/runs'
import { wallRestKey } from '../floors/besideWalls'
import { RestPieces } from './RestPieces'
import { wallMaterial } from './materials'
import { BandedWallBody, WallBody } from './WallBody'
import { HangingOutline } from './HangingOutline'
import { raisedTop, type TopPoint } from './toRoof'
import { skinSide } from './thickness'
import { wallHit } from './wallMath'
import { stripWall } from './wallShape'
import { emitWallClick, emitWallDown, emitWallMove, emitWallUp } from './wallPointer'
import { pickData } from '../../core/pick'
import { useWallRuns } from '../finishes/levelRuns'
import { useIsHidden } from '../../core/visibility'
import { clickSlop, fromFinger } from '../../core/pointer'

const NO_OPENINGS: Opening[] = []
const NO_BANDS: Band[] = []
const NO_OPEN: OpenEnd[] = []
const NO_CLEAR: Clear[] = []
const noRaycast = () => null

interface WallMeshProps {
  wall: Wall
  openings: Opening[]
  bands: Band[]
  /** v16: the ends cut out for a corner window */
  open: OpenEnd[]
  /** v56 (SPEC v56 rule 6): where it would stand inside another wall's opening through more than one storey */
  clear: Clear[]
  /** v42: the side its unpainted ends and top follow (skinSide) */
  outside: Side
}

function WallMesh({ wall, openings, bands, open, clear, outside }: WallMeshProps) {
  const cutHeight = useWallCutHeight(wall.id)
  // v14: Plan's cut, whose top is drawn in the section colour.
  const section = usePlanSectioned(wall.id)
  const { base, relation } = useLevelPlace(wall.levelId)
  // Any shown wall answers the select tool; the building tools see only the active level's walls.
  const active = relation === 'active'
  const bending = useBendStore((s) => s.bending === wall.id)
  const selecting = useUI((s) => s.tool === 'select')
  // The brush takes any shown wall, as the select tool does; it finds them by its own rays.
  const picking = useUI((s) => s.tool === 'select' || s.tool === 'paint')
  // Under any other tool the walls stay silent, so that drawing passes through to the ground. v44 (SPEC v44 E1): the
  // opening tool takes the walls of any shown level.
  const pointing = useUI((s) => s.tool === 'opening' || (active && s.tool === 'shape'))
  // v14: a hidden wall draws nothing; it still joins, makes rooms and holds up slabs (bands are worked out from all).
  const hidden = useIsHidden('wall', wall)
  // v15: an "up to roof" wall's top, as a key; only drawn while the wall is shown whole (not cut, not in Plan).
  const raisedKey = useHouse((s) => {
    const own = s.doc.walls[wall.id]
    if (!own?.toRoof) return 'null'
    const full = wallTop(s.doc, own) - bottomOf(own)
    return cutHeight >= full - 1e-6 ? JSON.stringify(raisedTop(s.doc, own)) : 'null'
  })
  const raised = useMemo(() => JSON.parse(raisedKey) as TopPoint[] | null, [raisedKey])
  // v43 (SPEC v43 J3): where the level's slabs lie under the wall they fill the strip its rest would; '' keeps it whole.
  const rest = useHouse((s) => wallRestKey(s.doc, wall.id))
  // v43 (SPEC v43 J2): the runs its faces and its rest's take u from.
  const runs = useWallRuns(wall)
  const strip = useMemo(() => stripWall(wall), [wall])
  // The same in the strip's own heights, which start a slab lower.
  const stripClear = useMemo(() => clear.map((one) => ({ ...one, low: one.low + SLAB_THICKNESS, high: one.high + SLAB_THICKNESS })), [clear])
  // v24 (SPEC H6): in Plan, a wall hanging over the active level is only a dashed outline (and a footprint Select picks).
  const hanging = usePlanHanging(wall.id)

  const select = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > clickSlop()) return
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
  // v20 rule 7: a finger has no hover, so its press and release are reported too. A mouse's go on as before.
  const press = (event: ThreeEvent<PointerEvent>) => {
    if (event.button === 0 && fromFinger(event)) emitWallDown(wallHit(wall, event.point), event)
  }
  const release = (event: ThreeEvent<PointerEvent>) => {
    if (event.button === 0 && fromFinger(event)) emitWallUp(wallHit(wall, event.point), event)
  }

  if (relation === 'above' || hidden) return null
  if (hanging) {
    return (
      <group position-y={base} userData={pickData({ selection: { kind: 'wall', id: wall.id } })} onClick={selecting ? select : undefined}>
        <HangingOutline wall={wall} selecting={selecting} />
      </group>
    )
  }
  // v13: a wall on a platform stands on it; its openings and bands count from there (SPEC v13 rule 11).
  const bottom = bottomOf(wall)
  return (
    <group
      position-y={base + bottom}
      userData={pickData({ selection: { kind: 'wall', id: wall.id } })}
      // Hidden, never unmounted, while its bent preview stands in for it.
      visible={!bending}
      onClick={selecting ? select : pointing ? pick : undefined}
      onPointerMove={pointing ? hover : undefined}
      onPointerOut={pointing ? () => emitWallMove(null) : undefined}
      onPointerDown={pointing ? press : undefined}
      onPointerUp={pointing ? release : undefined}
    >
      <BandedWallBody
        wall={wall}
        openings={openings}
        cutHeight={cutHeight}
        bands={bands}
        materialFor={wallMaterial}
        parts
        shadows
        raycast={active || picking || pointing ? Mesh.prototype.raycast : noRaycast}
        cutY={base + bottom}
        section={section}
        raised={raised}
        open={open}
        clear={clear}
        outside={outside}
        runs={runs}
      />
      {/* An upper wall rests on the slab's thickness, so it never floats where no room puts a slab under it. v43 (SPEC
          v43 J3): not where the slabs lie under the whole wall; their edges reach its face, where this would lie. v56 (SPEC
          v56 rule 1): in the wall's own paint, each face the part of the wall it is. */}
      {base > 0 && bottom === 0 && bands.length > 0 && rest !== '' && rest !== '[]' && (
        <RestPieces wall={strip} ends={bands[0].ends} outside={outside} pieces={rest} floor={base} raycast={active || picking || pointing ? Mesh.prototype.raycast : noRaycast} runs={runs} />
      )}
      {base > 0 && bottom === 0 && bands.length > 0 && rest === '' && (
        <group position-y={-SLAB_THICKNESS}>
          <WallBody
            wall={strip}
            openings={NO_OPENINGS}
            cutHeight={SLAB_THICKNESS}
            ends={bands[0].ends}
            clear={stripClear}
            materialFor={wallMaterial}
            parts
            strip
            outside={outside}
            shadows
            raycast={active || picking || pointing ? Mesh.prototype.raycast : noRaycast}
            cutY={base - SLAB_THICKNESS}
            runs={runs}
          />
        </group>
      )}
    </group>
  )
}

// Compared by value: a commit can make every object of the house anew (core/store.ts), so another one says nothing.
const MemoWallMesh = memo(WallMesh, (before, after) => JSON.stringify(before) === JSON.stringify(after))

export function WallMeshes() {
  const walls = useView((v) => v.walls)
  const openings = useView((v) => v.openings)
  const levels = useView((v) => v.levels)
  const activeId = useUI((s) => s.activeLevelId)
  // Only walls and levels shape the bands; reading the doc here keeps other changes from recomputing them.
  const bands = useMemo(() => wallBands({ ...useHouse.getState().doc, walls, levels }, activeId), [walls, levels, activeId])
  // v16: corner windows, found again from the walls and openings every time they change (SPEC v16 rule 9).
  const openEnds = useMemo(() => openCornerEnds({ ...useHouse.getState().doc, walls, openings, levels }), [walls, openings, levels])
  // v42 (SPEC v42 P1): the side each wall's unpainted ends and top wear, from the rooms beside it in the house as shown
  // (the same doc the card reads it on, so both agree).
  const outsides = useMemo(() => {
    const view = houseView(useHouse.getState().doc)
    return new Map(Object.values(walls).map((wall) => [wall.id, skinSide(view, wall)]))
  }, [walls])
  // v44 (SPEC v44 F2): each wall cuts the part of every opening it carries, its own and its neighbours'.
  const openingsByWall = useMemo(() => holesOn({ ...useHouse.getState().doc, walls, openings, levels }), [walls, openings, levels])
  // v56 (SPEC v56 rule 6): what of a wall stands inside a neighbour's opening through more than one storey is not drawn.
  const clear = useMemo(() => clearances({ ...useHouse.getState().doc, walls, openings, levels }, bands), [walls, openings, levels, bands])

  return Object.values(walls).map((wall) => (
    <MemoWallMesh
      key={wall.id}
      wall={wall}
      openings={openingsByWall.get(wall.id) ?? NO_OPENINGS}
      bands={bands.get(wall.id) ?? NO_BANDS}
      open={openEnds.get(wall.id) ?? NO_OPEN}
      clear={clear.get(wall.id) ?? NO_CLEAR}
      outside={outsides.get(wall.id) ?? 'left'}
    />
  ))
}
