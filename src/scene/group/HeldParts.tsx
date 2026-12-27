// The stairs and railings of a group in the hand, for its ghost (GroupGhost), drawn as the click will put them down (SPEC v55 rule
// 21): read from the house with the group in it, which insertClip has made for every place to see whether it can go there. Each is
// drawn from its own first point, in a group that stands there, and what it meets there comes as text: a slide past nothing builds
// nothing.
import { useMemo } from 'react'
import { placePoint, placeStair, type Clip, type Landed, type Placement } from '../../core/group'
import { bottomOf, levelBase, levelIndex, stairRise } from '../../core/levels'
import type { HouseDoc, Id, Railing, Selection, Stair, Vec2 } from '../../core/types'
import { houseView, useView } from '../../core/view'
import { isHidden } from '../../core/visibility'
import { solidOutlines } from '../../features/railings/railingBody'
import { RailingView } from '../../features/railings/RailingMeshes'
import { railingWallsNear, stairSite, stairStyleOf } from '../../features/stairStyles/layout'
import type { OpenSides } from '../../features/stairs/handrails'
import { openSides } from '../../features/stairs/openSides'
import { StairBody } from '../../features/stairs/StairParts'
import { GhostOutline } from '../highlight/GhostOutline'

interface HeldPartsProps {
  clip: Clip
  placement: Placement
  /** clip level id → level id in this house; missing ones keep their id */
  levels?: Record<Id, Id>
  invalid: boolean
  /** the house with the group in it; none where it cannot go */
  landed?: Landed
}

/** A paste gives its parts new ids at every place it is tried in; what is drawn goes by this one. */
const HELD = 'held'

function HeldStair({ stair, house, invalid }: { stair: Stair; house: HouseDoc; invalid: boolean }) {
  const shape = JSON.stringify({ ...stair, id: HELD, at: { x: 0, z: 0 } })
  const styled = stairStyleOf(stair) !== undefined
  const site = styled ? JSON.stringify(stairSite(house, stair)) : undefined
  const sides = !styled && stair.handrail === 'auto' ? JSON.stringify(openSides(house, stair)) : null
  const height = stairRise(house, stair)
  const base = levelBase(house, stair.levelId) + bottomOf(stair)
  const parts = useMemo(
    () => <StairBody stair={JSON.parse(shape) as Stair} open={sides ? (JSON.parse(sides) as OpenSides) : undefined} site={site} height={height} base={base} look={invalid ? 'invalid' : 'ghost'} />,
    [shape, sides, site, height, base, invalid],
  )
  return <group position={[stair.at.x, 0, stair.at.z]}>{parts}</group>
}

/** Rounded far below what is drawn, so that the same shape elsewhere is the same text. */
const tidy = (v: number) => Math.round(v * 1e9) / 1e9 + 0

function HeldRailing({ railing, house, invalid }: { railing: Railing; house: HouseDoc; invalid: boolean }) {
  const [foot] = railing.nodes
  const near = (p: Vec2): Vec2 => ({ x: tidy(p.x - foot.x), z: tidy(p.z - foot.z) })
  const shape = JSON.stringify({ ...railing, id: HELD, along: undefined, nodes: railing.nodes.map(near) })
  const body = railing.kind === 'solid' ? JSON.stringify(solidOutlines(house, railing).map((outline) => outline.map(near))) : null
  const walls = railing.style ? JSON.stringify(railingWallsNear(house, railing).map((wall) => ({ ...wall, quad: wall.quad.map(near) }))) : undefined
  const parts = useMemo(
    () => <RailingView railing={JSON.parse(shape) as Railing} body={body ? (JSON.parse(body) as Vec2[][]) : undefined} walls={walls} pickable={false} selecting={false} drawn={invalid ? 'invalid' : 'ghost'} />,
    [shape, body, walls, invalid],
  )
  return <group position={[foot.x, 0, foot.z]}>{parts}</group>
}

/** The group's stairs and railings where it cannot go: placed, in the house as it is. */
function placedIn(house: HouseDoc, clip: Clip, placement: Placement, levels?: Record<Id, Id>) {
  // What is on a level this house lacks cannot be drawn at its height.
  const here = <T extends { levelId: Id }>(list: readonly T[]) => list.map((one) => ({ ...one, levelId: levels?.[one.levelId] ?? one.levelId })).filter((one) => levelIndex(house, one.levelId) >= 0)
  return {
    stairs: here(clip.stairs).map((stair) => placeStair(stair, placement)),
    railings: here(clip.railings ?? []).map((railing) => ({ ...railing, nodes: railing.nodes.map((p) => placePoint(p, placement)) })),
  }
}

function landedParts({ doc, selected }: Landed) {
  const ids = (kind: Selection['kind']) => selected.filter((one) => one.kind === kind).map((one) => one.id)
  return { stairs: ids('stair').map((id) => doc.stairs[id]), railings: ids('railing').map((id) => doc.railings[id]) }
}

export function HeldParts({ clip, placement, levels, invalid, landed }: HeldPartsProps) {
  const view = useView((v) => v)
  if (clip.stairs.length + (clip.railings?.length ?? 0) === 0) return null
  const house = landed ? houseView(landed.doc) : view
  const { stairs, railings } = landed ? landedParts(landed) : placedIn(house, clip, placement, levels)
  return (
    <GhostOutline off={invalid}>
      {stairs.map((stair, i) => (isHidden(house, 'stair', stair) ? null : <HeldStair key={`stair:${i}`} stair={stair} house={house} invalid={invalid} />))}
      {railings.map((railing, i) => (isHidden(house, 'railing', railing) ? null : <HeldRailing key={`railing:${i}`} railing={railing} house={house} invalid={invalid} />))}
    </GhostOutline>
  )
}
