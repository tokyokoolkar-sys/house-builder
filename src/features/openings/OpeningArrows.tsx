// The selected opening's two arrows (SPEC v7 Q2): up at the middle of its head (the height; the sill stays) and,
// for glass and bare holes, down at the middle of its sill (the sill; the head stays). They sit a hair in front
// of the wall's left face. The side handles stay as they are. The drag shows through the resize preview.
import { useIsUnhandled } from '../../core/visibility'
import { OPENING_MIN_SIZE } from '../../core/constants'
import { bottomOf, levelBase } from '../../core/levels'
import { useHouse } from '../../core/store'
import type { Opening, OpeningSpec, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { ArrowHandle } from '../../scene/ArrowHandle'
import { METRE_STEPS } from '../../scene/arrowMath'
import { wallSides } from '../../core/wallFaces'
import { formatMetres } from '../walls/label'
import { useWallCutHeight, wallLeftNormalAt, wallPointAt } from '../walls'
import { hasSillArrow, withHead, withSill } from './arrowEdit'
import { isDragging } from './drag'
import { editOpening, placedOf, placedProblem, resizeOpening } from './edit'
import { useOpeningGhost } from './ghostStore'
import { openingTopFor } from './limit'
import { frameCentre, frameDepth } from './openingModel'
import { hiddenByCut } from './placement'
import { useResizePreview } from './resizeStore'
import { openingShape } from '../../core/openingShape'
import { BAR_ON } from '../bar/barFlag'
import { typedMetres } from '../bar/typedValue'
import { ValueTag, type TypedValue } from '../bar/ValueTag'
import { cardPatch } from './spec'

/** how far the arrows stand in front of the wall face */
const FACE_GAP = 0.03

const vector = ({ x, y, z }: { x: number; y: number; z: number }): [number, number, number] => [x, y, z]

function Arrows({ opening, wall }: { opening: Opening; wall: Wall }) {
  const preview = useResizePreview((s) => (s.preview?.id === opening.id ? s.preview.placed : null))
  const placed = preview ?? placedOf(opening)
  const { spec, offset } = placed
  // v13: heights on the wall count from its bottom, which may stand on a platform.
  const base = useHouse((s) => levelBase(s.doc, wall.levelId)) + bottomOf(wall)
  const top = useHouse((s) => openingTopFor(s.doc, wall))
  // On the wall's own line (the arc, where it bows), not on the opening's chord, which lies behind it.
  const centre = wallPointAt(wall, offset)
  const normal = wallLeftNormalAt(wall, offset)
  // Clear of the frame's outside, and of the wall's left face when the frame stands on the other side.
  const lift = Math.max(frameCentre(wall, opening) + frameDepth(wall, opening) / 2, wallSides(wall).left) + FACE_GAP
  const at = (y: number) => ({ x: centre.x + normal.x * lift, y: base + y, z: centre.z + normal.z * lift })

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
  // v37 prototype (?bar): the sizes shown on the object take a typed value through the card's own path: the same
  // range, step and opening rules as its fields, one commit, a toast when refused.
  const cardEdit = (patch: Partial<OpeningSpec>) => {
    const asked = cardPatch(committed, patch)
    if (asked.toast) useUI.getState().toast(asked.toast)
    if (asked.spec !== committed) editOpening(opening.id, asked.spec)
  }
  const sized = (name: string, caption: string, key: 'width' | 'height' | 'sill', min: number, max: number): TypedValue => ({
    name,
    caption,
    value: committed[key],
    format: formatMetres,
    parse: (text) => typedMetres(text, { min, max, step: METRE_STEPS.step }),
    commit: (value) => cardEdit({ [key]: value }),
  })
  // A round opening's width and height are one diameter, which stays on the card.
  const round = openingShape(committed) === 'round'
  return (
    <>
      {BAR_ON && !round ? <ValueTag typed={sized('Width', 'W', 'width', OPENING_MIN_SIZE, 10)} position={vector(at(spec.sill + spec.height / 2))} /> : null}
      <ArrowHandle
        typed={BAR_ON && !round ? sized('Height', 'H', 'height', OPENING_MIN_SIZE, 6) : undefined}
        name="head"
        at={at(spec.sill + spec.height)}
        direction={{ x: 0, y: 1, z: 0 }}
        value={head}
        // The wall's top may already be below the head (red); the arrow then only goes down.
        rule={{ min: committed.sill + OPENING_MIN_SIZE, max: Math.max(top, head), ...METRE_STEPS }}
        format={formatMetres}
        onDrag={(value) => show(withHead(committed, value))}
        onEnd={(value) => end(value, (v) => withHead(committed, v))}
        label="Change opening height"
      />
      {hasSillArrow(committed) ? (
        <ArrowHandle
          typed={BAR_ON ? sized('Sill', 'Sill', 'sill', 0, 6) : undefined}
          name="sill"
          at={at(spec.sill)}
          direction={{ x: 0, y: -1, z: 0 }}
          value={committed.sill}
          // Pointing down: pulling it down lowers the sill.
          valueAt={(along, start) => start - along}
          rule={{ min: 0, max: head - OPENING_MIN_SIZE, ...METRE_STEPS }}
          format={formatMetres}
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
 * move drag stands in for it.
 */
export function OpeningArrows() {
  const id = useUI((s) => (s.tool === 'select' && !s.editing && s.selection?.kind === 'opening' ? s.selection.id : null))
  const opening = useHouse((s) => (id === null ? undefined : s.doc.openings[id]))
  const wall = useHouse((s) => (opening ? s.doc.walls[opening.wallId] : undefined))
  const active = useUI((s) => (wall ? s.activeLevelId === wall.levelId : false))
  const cutHeight = useWallCutHeight(opening?.wallId ?? '')
  const moving = useOpeningGhost((s) => (opening ? isDragging(s.ghost, opening.id, opening.offset) : false))
  const unhandled = useIsUnhandled('opening', opening)
  if (!opening || !wall || !active || moving || unhandled || hiddenByCut(opening, cutHeight)) return null
  // Keyed, so a drag never carries over to another opening.
  return <Arrows key={opening.id} opening={opening} wall={wall} />
}
