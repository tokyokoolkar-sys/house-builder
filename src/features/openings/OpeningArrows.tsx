// The selected opening's arrows (SPEC v7 Q2): up at the middle of its head (the height; the sill stays), for glass and bare
// holes down at the middle of its sill (the sill; the head stays), and v57 down where an arch springs from its sides (its rise).
// They sit a hair in front of the wall's left face. The side handles stay as they are. The drag shows through the resize preview.
import { ARCH_RISE_MIN, OPENING_MIN_SIZE, ROUND_MAX, ROUND_MIN } from '../../core/constants'
import { bottomOf, levelBase, levelRelation } from '../../core/levels'
import { archRise, openingShape, springing } from '../../core/openingShape'
import { useHouse } from '../../core/store'
import type { Id, Opening, OpeningSpec, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { useIsUnhandled } from '../../core/visibility'
import { wallSides } from '../../core/wallFaces'
import { ArrowHandle } from '../../scene/ArrowHandle'
import { METRE_STEPS } from '../../scene/arrowMath'
import { useHandled } from '../../scene/handled'
import { sizeText } from '../../scene/typedSize'
import { wallLeftNormalAt, wallPointAt } from '../walls'
import { hasSillArrow, ofHeight, ofSill, withHead, withRise, withSill } from './arrowEdit'
import type { Ask } from './changed'
import { isDragging } from './drag'
import { changeOpenings, placedOf } from './edit'
import { useOpeningGhost } from './ghostStore'
import { frameCentre, frameDepth } from './openingModel'
import { hiddenByCut } from './placement'
import { useOpeningCut } from './openingCut'
import { reachOf } from './stand'
import { showSizes, useResizePreview } from './resizeStore'

/** how far the arrows stand in front of the wall face */
const FACE_GAP = 0.03
/** an arch springing nearer its sill than this has its arrow off the middle, clear of the sill's */
const LOW_SPRINGING = 0.3
/** v57: what a typed size is held to, as the card's; what the wall has no room for is refused there and said */
const TYPED = { max: 6, step: METRE_STEPS.fineStep }

const ON_THE_FLOOR = 'Doors stand on the floor'

/** What an arrow makes of an opening's own spec. */
type Edit = (own: OpeningSpec) => OpeningSpec
const asking = (edit: Edit): Ask => (own) => ({ spec: edit(placedOf(own).spec), offset: own.offset })

function Arrows({ ids, opening, wall }: { ids: readonly Id[]; opening: Opening; wall: Wall }) {
  const preview = useResizePreview((s) => (s.preview?.id === opening.id ? s.preview.placed : null))
  const { spec, offset } = preview ?? placedOf(opening)
  // v13: heights on the wall count from its bottom, which may stand on a platform.
  const base = useHouse((s) => levelBase(s.doc, wall.levelId)) + bottomOf(wall)
  // v44 (SPEC v44 E2): up through the floor onto the wall above, where its walls pass up.
  const top = useHouse((s) => reachOf(s.doc, opening))
  const committed = placedOf(opening).spec
  const head = committed.sill + committed.height
  const rise = archRise(committed)
  const round = openingShape(committed) === 'round'

  // On the wall's own line (the arc, where it bows), not on the opening's chord, which lies behind it.
  const normal = wallLeftNormalAt(wall, offset)
  // Clear of the frame's outside, and of the wall's left face when the frame stands on the other side.
  const lift = Math.max(frameCentre(wall, opening) + frameDepth(wall, opening) / 2, wallSides(wall).left) + FACE_GAP
  const at = (y: number, along = offset) => {
    const [p, n] = [wallPointAt(wall, along), wallLeftNormalAt(wall, along)]
    return { x: p.x + n.x * lift, y: base + y, z: p.z + n.z * lift }
  }
  // Seen from above their numbers stand off the wall, on the side the arrows are.
  const normal3 = { x: normal.x, y: 0, z: normal.z }

  /** Shows them as dragged, or says why not; the committed openings are the start of every move. */
  const show = (edit: Edit) => showSizes(ids, opening.id, { spec: edit(committed), offset: opening.offset }, asking(edit))
  const end = (value: number | null, edit: (value: number) => Edit) => {
    useResizePreview.setState({ preview: null })
    if (value !== null) changeOpenings('Resize', ids, asking(edit(value)))
  }
  const type = (edit: (own: OpeningSpec, size: number) => OpeningSpec) => (size: number) => changeOpenings('Resize', ids, asking((own) => edit(own, size)))
  const typeSill = (sill: number) => changeOpenings('Resize', ids, (own) => (hasSillArrow(own) ? { spec: ofSill(placedOf(own).spec, sill), offset: own.offset } : ON_THE_FLOOR))
  const several = ids.length > 1

  // v57 (SPEC v57 rule 26): by as much for each, from its own size.
  const headBy = (value: number): Edit => (own) => withHead(own, own.sill + own.height + value - head)
  const sillBy = (value: number): Edit => (own) => (hasSillArrow(own) ? withSill(own, own.sill + value - committed.sill) : own)
  const riseBy = (value: number): Edit => (own) => withRise(own, archRise(own) + value - rise)
  return (
    <>
      <ArrowHandle
        name="head"
        at={at(spec.sill + spec.height)}
        direction={{ x: 0, y: 1, z: 0 }}
        value={head}
        // The wall's top may already be below the head (red); the arrow then only goes down.
        rule={{ min: committed.sill + (round ? ROUND_MIN : OPENING_MIN_SIZE), max: Math.max(top, head), ...METRE_STEPS }}
        format={sizeText}
        // The opening's own height, not how high its head is.
        number={{
          word: round ? 'Diameter' : 'Height',
          of: (v) => v - committed.sill,
          aside: normal3,
          rule: round ? { min: ROUND_MIN, max: ROUND_MAX, step: TYPED.step } : { min: OPENING_MIN_SIZE, ...TYPED },
          onType: type(ofHeight),
          several,
        }}
        onDrag={(value) => show(headBy(value))}
        onEnd={(value) => end(value, headBy)}
        label={round ? 'Change opening diameter' : 'Change opening height'}
      />
      {hasSillArrow(committed) ? (
        <ArrowHandle
          name="sill"
          at={at(spec.sill)}
          direction={{ x: 0, y: -1, z: 0 }}
          value={committed.sill}
          // Pointing down: pulling it down lowers the sill.
          valueAt={(along, start) => start - along}
          rule={{ min: 0, max: head - (round ? ROUND_MIN : OPENING_MIN_SIZE), ...METRE_STEPS }}
          format={sizeText}
          number={{ word: 'Above floor', aside: normal3, rule: { min: 0, ...TYPED }, onType: typeSill, several }}
          onDrag={(value) => show(sillBy(value))}
          onEnd={(value) => end(value, sillBy)}
          label="Change opening sill"
        />
      ) : null}
      {rise > 0 ? (
        <ArrowHandle
          name="rise"
          at={at(spec.sill + springing(spec), springing(committed) < LOW_SPRINGING ? offset - spec.width / 4 : offset)}
          direction={{ x: 0, y: -1, z: 0 }}
          value={rise}
          rule={{ min: ARCH_RISE_MIN, max: Math.min(committed.width / 2, committed.height), ...METRE_STEPS }}
          format={sizeText}
          number={{ word: 'Rise', aside: normal3, rule: { min: ARCH_RISE_MIN, max: Math.min(committed.width / 2, committed.height), step: TYPED.step }, onType: type(withRise), several }}
          onDrag={(value) => show(riseBy(value))}
          onEnd={(value) => end(value, riseBy)}
          label="Change arch rise"
        />
      ) : null}
    </>
  )
}

/**
 * Under the select tool and out of edit mode only (SPEC v9 Q4); none while the cutaway hides the opening or a
 * move drag stands in for it. v44 (SPEC v44 E1): on any shown level, as its side handles are; none on a level above the
 * active one, which is not drawn. v57 (SPEC v57 rule 26): of several on the one selected last.
 */
export function OpeningArrows() {
  const ids = useHandled('opening')
  const id = ids.at(-1)
  const opening = useHouse((s) => (id === undefined ? undefined : s.doc.openings[id]))
  const wall = useHouse((s) => (opening ? s.doc.walls[opening.wallId] : undefined))
  const activeId = useUI((s) => s.activeLevelId)
  const shown = useHouse((s) => (wall ? levelRelation(s.doc, wall.levelId, activeId) !== 'above' : false))
  const moving = useOpeningGhost((s) => (opening ? isDragging(s.ghost, opening.id, opening.offset) : false))
  const unhandled = useIsUnhandled('opening', opening)
  const cut = useOpeningCut(opening)
  if (!opening || !wall || !shown || moving || unhandled || hiddenByCut(opening, cut)) return null
  // Keyed, so a drag never carries over to another opening.
  return <Arrows key={opening.id} ids={ids} opening={opening} wall={wall} />
}
