// v57: a railing in each look, in the hand and placed, for its shaders to be made before the first one shows (bar/HandsAhead).
import { use, useMemo, useState } from 'react'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useLook, type Look } from '../../core/look'
import { useHouse } from '../../core/store'
import type { Railing, Wall } from '../../core/types'
import { railingWallsNear } from '../stairStyles/layout'
import { newRailing } from './railingEdit'
import { solidOutlines } from './railingBody'
import type { RailingLook } from './railingLook'
import { RailingView } from './RailingMeshes'
import { useRailingSettings } from './railingSettings'
import { screenPictures, screenSorts } from './screen/screenAhead'

/** Off the lot, where nothing of the house meets it. */
const AWAY = 1000
const NODES = [{ x: AWAY, z: AWAY }, { x: AWAY + 3, z: AWAY }]
/** It begins at a wall, where it has a plate: a few of a sort are drawn otherwise than many (partMeshes). */
const WALL: Wall = { id: 'ahead', levelId: 'ground', a: { x: AWAY - 0.05, z: AWAY - 1 }, b: { x: AWAY - 0.05, z: AWAY + 1 }, bulge: 0, finish: { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() } }
const HOUSE = { ...emptyDoc(), walls: { ahead: WALL } }

/** what its pattern wears, drawn a little at a time, once for each look */
const drawn = new Map<Look, Promise<void>>()
function pictures(screen: Railing, look: Look): Promise<void> {
  if (!drawn.has(look)) drawn.set(look, new Promise((done) => void screenPictures(screen, look, done)))
  return drawn.get(look)!
}

/** A Screen that stands: its pattern is cut long after it is asked for, so a mesh of each sort of its own stands in for it. */
function Screen({ railing }: { railing: Railing }) {
  const look = useLook()
  use(pictures(railing, look))
  const [sorts] = useState(() => screenSorts(railing, look))
  return <primitive object={sorts} />
}

export function RailingAhead({ look }: { look: RailingLook }) {
  const [doc] = useState(() => useHouse.getState().doc)
  const [railing] = useState<Railing | null>(() => newRailing('ahead', { levelId: doc.levels[0].id, base: 0 }, NODES, { look, height: useRailingSettings.getState().height }))
  const body = useMemo(() => (railing?.kind === 'solid' ? solidOutlines(doc, railing) : undefined), [doc, railing])
  if (!railing) return null
  const common = { railing, body, walls: JSON.stringify(railingWallsNear(HOUSE, railing)), pickable: false, selecting: false }
  return (
    <>
      <RailingView {...common} drawn="ghost" />
      {railing.kind === 'screen' ? <Screen railing={railing} /> : <RailingView {...common} />}
    </>
  )
}
