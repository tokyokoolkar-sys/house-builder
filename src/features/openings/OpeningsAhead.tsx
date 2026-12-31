// v57: each door and window as it stands in a wall, for its shaders to be made before the first one shows (bar/HandsAhead). What waits
// under the pointer sees to its own (OpeningGhost).
import type { FC } from 'react'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { Opening, Wall } from '../../core/types'
import { DOOR_SPECS, WINDOW_SPECS, type PictureSpec } from '../bar/partPictures'
import { lookOf } from './openingLook'
import { OpeningMesh } from './OpeningMeshes'

/** Off the lot, where nothing of the house meets it. */
const AWAY = 1000
const wall: Wall = { id: 'ahead', levelId: 'ground', a: { x: AWAY, z: AWAY }, b: { x: AWAY + 6, z: AWAY }, bulge: 0, finish: { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() } }

function ahead(spec: PictureSpec): FC {
  const opening: Opening = { ...spec, id: 'ahead', wallId: wall.id, offset: 3, flip: false, frame: DEFAULT_FINISH.frame(spec.style), leaf: DEFAULT_FINISH.leaf() }
  const look = lookOf(opening, Infinity)
  return () => <OpeningMesh opening={opening} wall={wall} tool="select" selected={false} slides={look === 'door:swing' ? 'swings' : look === 'door:glass'} />
}

/** The glass door has a second leaf, and other handles on its thin frame. */
const { swing } = DOOR_SPECS
const SWINGS: readonly PictureSpec[] = [{ ...swing, width: 1.8 }, { ...swing, style: 'modern' }, { ...swing, width: 1.8, style: 'modern' }]

export const DOORS_AHEAD: readonly FC[] = [...Object.values(DOOR_SPECS), ...SWINGS].map(ahead)
export const WINDOWS_AHEAD: readonly FC[] = Object.values(WINDOW_SPECS).map(ahead)
