// v57 (SPEC v57 rule 19): what More has of shapes: letting go of what they are on, how one leans on a slope, and the glass of a hole
// through a roof. Their sizes stand on them, what they do and their colour in the bar.
import { useMemo } from 'react'
import { carrierOf } from '../../core/carrier'
import { shared } from '../../core/editEach'
import { useHouse } from '../../core/store'
import type { FreeShape, ShapeLean } from '../../core/types'
import { OptionGroup } from '../../hud/controls'
import { differing } from '../glass/differing'
import { GlassControls } from '../glass/GlassControls'
import { glassOfItem } from '../glass/glassModel'
import { GlassUnitControls } from '../openings/GlassUnitControls'
import { detachShape } from '../shapes/attach'
import { isSloped, leanOf } from '../shapes/flat'
import { setShapeLean } from '../shapes/shapeRules'
import { isGlazed, isRoofHole, SKYLIGHT_DEPTH, skylightUnit } from '../shapes/skylight/skylight'
import { setGlazed, setSkylightGlass, setSkylightUnit } from '../shapes/skylight/skylightEdit'
import { Choices } from './Choices'
import { everyOf, type Which } from './kinds/record'

interface Of {
  shapes: readonly FreeShape[]
}
const idsOf = (shapes: readonly FreeShape[]) => shapes.map(({ id }) => id)

function Detach({ shapes }: Of) {
  const { value: kind, mixed } = shared(shapes, (shape) => carrierOf(shape)!.kind)
  return (
    <OptionGroup label={mixed ? 'On walls, floors and roofs' : `On ${kind}`}>
      {/* An action, not a choice: a plain button in the options' look, as the card row's are. */}
      <button type="button" className="option-button" onClick={() => detachShape(idsOf(shapes))}>
        Detach
      </button>
    </OptionGroup>
  )
}

const LEANS: readonly { value: ShapeLean; name: string }[] = [{ value: 'square', name: 'Square to roof' }, { value: 'upright', name: 'Upright' }]
const LEAN_LABELS = { solid: 'Stands', cut: 'Goes in' } as const

/** v50: how one on a slope stands out of it or goes into it (SPEC v50 rule 12). */
function Lean({ shapes }: Of) {
  const { value: mode, mixed } = shared(shapes, (shape) => shape.mode)
  return <Choices label={mixed ? 'Stands or goes in' : LEAN_LABELS[mode]} choices={LEANS} now={shared(shapes, leanOf)} onPick={(lean) => void setShapeLean(idsOf(shapes), lean)} />
}

/** v50: whether a hole through a roof has glass, and which (SPEC v50 rule 15). */
function HoleGlass({ shapes }: Of) {
  const glazed = shapes.filter(isGlazed)
  const ids = idsOf(glazed)
  const glasses = glazed.map(glassOfItem)
  const { value: unit, mixed } = shared(glazed, skylightUnit)
  return (
    <>
      <Choices
        label="Glass"
        choices={[{ value: 'glazed', name: 'Glazed' }, { value: 'open', name: 'Open' }]}
        now={shared(shapes, (shape) => (isGlazed(shape) ? 'glazed' : 'open'))}
        onPick={(glass) => setGlazed(idsOf(shapes), glass === 'glazed')}
      />
      {glazed.length > 0 ? (
        <>
          <GlassControls key={ids.at(-1)} glass={glasses[glasses.length - 1]} mixed={differing(glasses)} onChange={(_glass, to) => setSkylightGlass(ids, to)} />
          <GlassUnitControls unit={unit} mixed={mixed} frameDepth={SKYLIGHT_DEPTH} onPick={(to) => setSkylightUnit(ids, to)} />
        </>
      ) : null}
    </>
  )
}

export function ShapeMore(which: Which) {
  const doc = useHouse((s) => s.doc)
  const { id, ids } = which
  const shapes = useMemo(() => everyOf({ id, ids }).flatMap((one) => (Object.hasOwn(doc.shapes, one) ? doc.shapes[one] : [])), [doc, id, ids])
  // On a cone everything is upright.
  const sloped = shapes.filter((shape) => isSloped(shape) && shape.tip === undefined)
  const carried = shapes.filter(carrierOf)
  const holes = shapes.filter(isRoofHole)
  return (
    <>
      {sloped.length > 0 ? <Lean shapes={sloped} /> : null}
      {carried.length > 0 ? <Detach shapes={carried} /> : null}
      {holes.length > 0 ? <HoleGlass shapes={holes} /> : null}
    </>
  )
}
