// v57: each door and window as it stands in a wall, for its shaders to be made before the first one shows (bar/HandsAhead), and
// what waits under the pointer for a picture that is picked: it sees to its own (OpeningGhost), but not before Bounced light is on.
import { DEFAULT_FINISH } from '../../core/finishes'
import type { Opening, Wall } from '../../core/types'
import type { Piece } from '../bar/kinds/record'
import { DOOR_SPECS, WINDOW_SPECS, type PictureSpec } from '../bar/partPictures'
import { lookOf } from './openingLook'
import { HeldOpening } from './OpeningGhost'
import { OpeningMesh } from './OpeningMeshes'

/** Off the lot, where nothing of the house meets it. */
const AWAY = 1000
const wall: Wall = { id: 'ahead', levelId: 'ground', a: { x: AWAY, z: AWAY }, b: { x: AWAY + 6, z: AWAY }, bulge: 0, finish: { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() } }

function ahead(spec: PictureSpec) {
  const opening: Opening = { ...spec, id: 'ahead', wallId: wall.id, offset: 3, flip: false, frame: DEFAULT_FINISH.frame(spec.style), leaf: DEFAULT_FINISH.leaf() }
  const look = lookOf(opening, Infinity)
  const slides = look === 'door:swing' ? 'swings' : look === 'door:glass'
  const Held: Piece = () => <HeldOpening opening={opening} wall={wall} slides={slides} />
  const Placed: Piece = () => <OpeningMesh opening={opening} wall={wall} tool="select" selected={false} slides={slides} />
  return { look, Held, Placed }
}

/** Both by the look that the strip frames, so that they go first with their picture picked (SPEC v57 rule 56). */
const pictured = (specs: readonly PictureSpec[]): readonly Piece[] =>
  specs.map(ahead).flatMap(({ look, Held, Placed }) => [Object.assign(Held, { look }), Object.assign(Placed, { look })])

/** The glass door has a second leaf, and other handles on its thin frame. Without a look: the light does not wait for what no picture lays. */
const { swing } = DOOR_SPECS
const SWINGS: readonly PictureSpec[] = [{ ...swing, width: 1.8 }, { ...swing, style: 'modern' }, { ...swing, width: 1.8, style: 'modern' }]

export const DOORS_AHEAD: readonly Piece[] = [...pictured(Object.values(DOOR_SPECS)), ...SWINGS.map((spec) => ahead(spec).Placed)]
export const WINDOWS_AHEAD: readonly Piece[] = pictured(Object.values(WINDOW_SPECS))
