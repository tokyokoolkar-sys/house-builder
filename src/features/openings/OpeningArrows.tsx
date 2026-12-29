// The selected opening's two arrows (SPEC v7 Q2): up at the middle of its head (the height; the sill stays) and,
// for glass and bare holes, down at the middle of its sill (the sill; the head stays). They sit a hair in front
// of the wall's left face. The side handles stay as they are. The drag shows through the resize preview.
import { useIsUnhandled } from '../../core/visibility'
import { OPENING_MIN_SIZE } from '../../core/constants'
import { bottomOf, levelBase, levelRelation } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Opening, OpeningSpec, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { ArrowHandle } from '../../scene/ArrowHandle'
import { METRE_STEPS } from '../../scene/arrowMath'
import { wallSides } from '../../core/wallFaces'
import { sizeText } from '../../scene/typedSize'
import { wallLeftNormalAt, wallPointAt } from '../walls'
import { hasSillArrow, withHead, withSill } from './arrowEdit'
import { isDragging } from './drag'
import { placedOf, placedProblem, resizeOpening } from './edit'
import { useOpeningGhost } from './ghostStore'
import { frameCentre, frameDepth } from './openingModel'
import { hiddenByCut } from './placement'
import { useOpeningCut } from './openingCut'
import { reachOf } from './stand'
import { useResizePreview } from './resizeStore'

/** how far the arrows stand in front of the wall face */
const FACE_GAP = 0.03

function Arrows({ opening, wall }: { opening: Opening; wall: Wall }) {
  const preview = useResizePreview((s) => (s.preview?.id === opening.id ? s.preview.placed : null))
  const placed = preview ?? placedOf(opening)
  const { spec, offset } = placed
  // v13: heights on the wall count from its bottom, which may stand on a platform.
  const base = useHouse((s) => levelBase(s.doc, wall.levelId)) + bottomOf(wall)
  // v44 (SPEC v44 E2): up through the floor onto the wall above, where its walls pass up.
  const top = useHouse((s) => reachOf(s.doc, opening))
  // On the wall's own line (the arc, where it bows), not on the opening's chord, which lies behind it.
  const centre = wallPointAt(wall, offset)
  const normal = wallLeftNormalAt(wall, offset)
  // Clear of the frame's outside, and of the wall's left face when the frame stands on the other side.
  const lift = Math.max(frameCentre(wall, opening) + frameDepth(wall, opening) / 2, wallSides(wall).left) + FACE_GAP
  const at = (y: number) => ({ x: centre.x + normal.x * lift, y: base + y, z: centre.z + normal.z * lift })

  // Seen from above their numbers stand off the wall, on the side the arrows are.
  const normal3 = { x: normal.x, y: 0, z: normal.z }

  /** Shows the spec as dragged, or says why not; the committed opening is the start of every move. */
  const show = (next: OpeningSpec) => {
    const asked = { spec: next, offset: opening.offset }
    const problem = placedProblem(useHouse.getState().doc, opening.id, asked)
    if (problem) return problem
    useResizePreview.setState({ preview: { id: opening.id, placed: asked } })
  }
  const end = (value: number | null, edit: (value: number) => OpeningSpec) => {
    useResizePreview.setState({ preview: null })
    if (value !== null) resizeOpening(opening.id, { spec: edit(value), offset: opening.offset })
  }
  const committed = placedOf(opening).spec
  const head = committed.sill + committed.height
  return (
    <>
      <ArrowHandle
        name="head"
        at={at(spec.sill + spec.height)}
        direction={{ x: 0, y: 1, z: 0 }}
        value={head}
        // The wall's top may already be below the head (red); the arrow then only goes down.
        rule={{ min: committed.sill + OPENING_MIN_SIZE, max: Math.max(top, head), ...METRE_STEPS }}
        format={sizeText}
        // The opening's own height, not how high its head is.
        number={{ word: 'Height', of: (v) => v - committed.sill, to: (height) => height + committed.sill, aside: normal3 }}
        onDrag={(value) => show(withHead(committed, value))}
        onEnd={(value) => end(value, (v) => withHead(committed, v))}
        label="Change opening height"
      />
      {hasSillArrow(committed) ? (
        <ArrowHandle
          name="sill"
          at={at(spec.sill)}
          direction={{ x: 0, y: -1, z: 0 }}
          value={committed.sill}
          // Pointing down: pulling it down lowers the sill.
          valueAt={(along, start) => start - along}
          rule={{ min: 0, max: head - OPENING_MIN_SIZE, ...METRE_STEPS }}
          format={sizeText}
          number={{ word: 'Above floor', aside: normal3 }}
          onDrag={(value) => show(withSill(committed, value))}
          onEnd={(value) => end(value, (v) => withSill(committed, v))}
          label="Change opening sill"
        />
      ) : null}
    </>
  )
}

/**
 * Under the select tool and out of edit mode only (SPEC v9 Q4); none while the cutaway hides the opening or a
 * move drag stands in for it. v44 (SPEC v44 E1): on any shown level, as its side handles are; none on a level above the
 * active one, which is not drawn.
 */
export function OpeningArrows() {
  const id = useUI((s) => (s.tool === 'select' && !s.editing && s.selection?.kind === 'opening' ? s.selection.id : null))
  const opening = useHouse((s) => (id === null ? undefined : s.doc.openings[id]))
  const wall = useHouse((s) => (opening ? s.doc.walls[opening.wallId] : undefined))
  const activeId = useUI((s) => s.activeLevelId)
  const shown = useHouse((s) => (wall ? levelRelation(s.doc, wall.levelId, activeId) !== 'above' : false))
  const moving = useOpeningGhost((s) => (opening ? isDragging(s.ghost, opening.id, opening.offset) : false))
  const unhandled = useIsUnhandled('opening', opening)
  const cut = useOpeningCut(opening)
  if (!opening || !wall || !shown || moving || unhandled || hiddenByCut(opening, cut)) return null
  // Keyed, so a drag never carries over to another opening.
  return <Arrows key={opening.id} opening={opening} wall={wall} />
}
