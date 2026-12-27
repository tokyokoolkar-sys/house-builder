// The stairs and railings of a group in the hand, drawn as they will stand (SPEC v55 rule 21), for its ghost (GroupGhost). Each is
// built once where the group's turn or mirror has it, and slid from there: the pointer only moves it.
import { useMemo } from 'react'
import { placePoint, placeStair, type Clip, type Placement } from '../../core/group'
import { bottomOf, levelBase, levelIndex, stairRise } from '../../core/levels'
import type { HouseDoc, Id, Railing, Stair, Vec2 } from '../../core/types'
import { useView } from '../../core/view'
import { RailingGhost } from '../../features/railings/RailingMeshes'
import type { OpenSides } from '../../features/stairs/handrails'
import { openSides } from '../../features/stairs/openSides'
import { StairParts } from '../../features/stairs/StairParts'
import { GhostOutline } from '../highlight/GhostOutline'

interface HeldPartsProps {
  clip: Clip
  placement: Placement
  /** clip level id → level id in this house; missing ones keep their id */
  levels?: Record<Id, Id>
  invalid: boolean
  /** true for a move or a turn: the group's own walls leave where they stand */
  replaces: boolean
}

/** The house with the group's walls where they land, for the sides of its stairs they close. */
function withWalls(view: HouseDoc, clip: Clip, placement: Placement, level: (id: Id) => Id, replaces: boolean): HouseDoc {
  if (clip.walls.length === 0) return view
  const placed = clip.walls.map((wall) => ({
    ...wall,
    id: replaces ? wall.id : `held:${wall.id}`,
    levelId: level(wall.levelId),
    a: placePoint(wall.a, placement),
    b: placePoint(wall.b, placement),
    bulge: placement.mirror ? -wall.bulge : wall.bulge,
  }))
  return { ...view, walls: { ...view.walls, ...Object.fromEntries(placed.map((wall) => [wall.id, wall])) } }
}

function HeldStair({ stair, house, offset, invalid }: { stair: Stair; house: HouseDoc; offset: Vec2; invalid: boolean }) {
  // As text, so it is built anew only when they change.
  const sides = stair.handrail === 'auto' ? JSON.stringify(openSides(house, { ...stair, at: { x: stair.at.x + offset.x, z: stair.at.z + offset.z } })) : null
  const height = stairRise(house, stair)
  const base = levelBase(house, stair.levelId) + bottomOf(stair)
  return useMemo(
    () => <StairParts stair={stair} open={sides ? (JSON.parse(sides) as OpenSides) : undefined} height={height} base={base} look={invalid ? 'invalid' : 'ghost'} />,
    [stair, sides, height, base, invalid],
  )
}

function HeldRailing({ railing, invalid }: { railing: Railing; invalid: boolean }) {
  return useMemo(() => <RailingGhost railing={railing} invalid={invalid} />, [railing, invalid])
}

export function HeldParts({ clip, placement, levels, invalid, replaces }: HeldPartsProps) {
  const view = useView((v) => v)
  const { centre, angle, mirror, offset = { x: 0, z: 0 } } = placement
  const [cx, cz] = [centre.x, centre.z]
  const { stairs, railings } = useMemo(() => {
    const still: Placement = { centre: { x: cx, z: cz }, angle, mirror }
    // What is on a level this house lacks cannot be placed, nor drawn at its height.
    const here = <T extends { levelId: Id }>(list: readonly T[]) => list.map((one) => ({ ...one, levelId: levels?.[one.levelId] ?? one.levelId })).filter((one) => levelIndex(view, one.levelId) >= 0)
    return {
      stairs: here(clip.stairs).map((stair) => placeStair(stair, still)),
      railings: here(clip.railings ?? []).map((railing) => ({ ...railing, nodes: railing.nodes.map((p) => placePoint(p, still)) })),
    }
  }, [clip, levels, view, cx, cz, angle, mirror])
  if (stairs.length + railings.length === 0) return null
  const house = stairs.some((stair) => stair.handrail === 'auto') ? withWalls(view, clip, placement, (id) => levels?.[id] ?? id, replaces) : view
  const parts = (
    <group position={[offset.x, 0, offset.z]}>
      {stairs.map((stair) => (
        <HeldStair key={stair.id} stair={stair} house={house} offset={offset} invalid={invalid} />
      ))}
      {railings.map((railing) => (
        <HeldRailing key={railing.id} railing={railing} invalid={invalid} />
      ))}
    </group>
  )
  return invalid ? parts : <GhostOutline>{parts}</GhostOutline>
}
