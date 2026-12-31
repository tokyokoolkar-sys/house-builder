// v57: each door and window as it stands in a wall, for its shaders to be made before the first one shows (bar/HandsAhead), and
// what waits under the pointer for a picture that is picked: it sees to its own (OpeningGhost), but not before Bounced light is on.
import type { FC } from 'react'
import { DEFAULT_FINISH } from '../../core/finishes'
import type { Opening } from '../../core/types'
import { DOOR_SPECS, WINDOW_SPECS, type PictureSpec } from '../bar/partPictures'
import { Held, Stands } from './OpeningAhead'

const asPicture = (spec: PictureSpec): Opening => ({ ...spec, id: 'ahead', wallId: 'ahead', offset: 3, flip: false, frame: DEFAULT_FINISH.frame(spec.style), leaf: DEFAULT_FINISH.leaf() })
const both = (specs: readonly PictureSpec[]): readonly FC[] => specs.map(asPicture).flatMap((opening) => [() => <Held opening={opening} />, () => <Stands opening={opening} />])

/** The glass door has a second leaf, and other handles on its thin frame, which no picture lays. */
const { swing } = DOOR_SPECS
const SWINGS: readonly PictureSpec[] = [{ ...swing, width: 1.8 }, { ...swing, style: 'modern' }, { ...swing, width: 1.8, style: 'modern' }]

export const DOORS_AHEAD: readonly FC[] = [...both(Object.values(DOOR_SPECS)), ...SWINGS.map(asPicture).map((opening) => () => <Stands opening={opening} />)]
export const WINDOWS_AHEAD: readonly FC[] = both(Object.values(WINDOW_SPECS))
