// v57: the door or window that a click would put in, for its shaders to be made before it shows (bar/HandsAhead).
import { useState } from 'react'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { currentLook } from '../../core/look'
import type { Opening, Wall } from '../../core/types'
import { Textured } from '../finishes/FinishesAhead'
import { isThin } from '../glass/glassUnit'
import { HeldOpening } from './OpeningGhost'
import { slidesIn } from './openingLook'
import { OpeningMesh } from './OpeningMeshes'
import { finishesToPlace } from './openingSettings'
import { openingToPlace, unitToPlace } from './placeOpening'

/** Off the lot, where nothing of the house meets it. */
const AWAY = 1000
const wall: Wall = { id: 'ahead', levelId: 'ground', a: { x: AWAY, z: AWAY }, b: { x: AWAY + 6, z: AWAY }, bulge: 0, finish: { left: DEFAULT_FINISH.wall(), right: DEFAULT_FINISH.wall() } }

const doc = { ...emptyDoc(), walls: { [wall.id]: wall } }

export const Held = ({ opening }: { opening: Opening }) => <HeldOpening opening={opening} wall={wall} slides={slidesIn(doc, wall, opening)} />
export const Stands = ({ opening }: { opening: Opening }) => <OpeningMesh opening={opening} wall={wall} tool="select" selected={false} slides={slidesIn(doc, wall, opening)} />

/** The one in the hand, with the glass, the unit and the finishes a click gives it (placeOpeningAt). */
export function OpeningAhead() {
  const [opening] = useState(() => {
    const placed = openingToPlace(doc, wall.id, 3)
    if (!placed) return null
    const unit = unitToPlace(placed.fill)
    return { ...placed, id: 'ahead', ...finishesToPlace(placed), ...(isThin(unit) ? {} : { unit }) }
  })
  return opening && (
    <>
      <Held opening={opening} />
      <Stands opening={opening} />
      {/* A texture of theirs shows only once it stands: in the hand its colour alone does. */}
      {currentLook() === 'new' ? [opening.frame, opening.leaf].map((finish, i) => (finish?.texture ? <Textured key={i} family="trim" finish={finish} stands /> : null)) : null}
    </>
  )
}
