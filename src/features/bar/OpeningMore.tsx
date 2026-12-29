// v57 (SPEC v57 rule 19): what More has of doors and windows: what fills them, their shape, their glass and where they stand in the
// wall. Their sizes are at their handles, their colours in the bar.
import { OPENING_FILLS, OPENING_SHAPES, PANES_ACROSS_MAX, PANES_DOWN_MAX, STEP_UP, WINDOW_STYLES } from '../../core/constants'
import { shared, type Shared } from '../../core/editEach'
import { glassFixed, openingShape } from '../../core/openingShape'
import { useHouse } from '../../core/store'
import type { HouseDoc, Opening, OpeningDepth, OpeningFill, OpeningShape, OpeningSpec, WindowStyle } from '../../core/types'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { differing } from '../glass/differing'
import { GlassControls } from '../glass/GlassControls'
import { glassOfItem } from '../glass/glassModel'
import { THIN } from '../glass/glassUnit'
import { chainFitDepth, chainOf } from '../openings/corner'
import { editOpeningGlass, editOpeningGlazing, editOpeningUnit, patchOpenings, setOpeningDepth } from '../openings/edit'
import { GlassUnitControls } from '../openings/GlassUnitControls'
import { slidesIn } from '../openings/openingLook'
import { frameDepth } from '../openings/openingModel'
import { paneLimits } from '../openings/panesShown'
import { DOORS_ARE_RECT_OR_ARCH } from '../openings/placement'
import { panelDepth } from '../openings/slidingDoor'
import { arcOf, bendsWithWall } from '../walls'
import { opposite, outsideSide } from '../walls/thickness'
import { everyOf, type Which } from './kinds/record'
import { MIXED } from './mixed'

const FILLS: Record<OpeningFill, string> = { none: 'Hole', door: 'Door', doubleDoor: 'Double door', glass: 'Glass' }
const SHAPES: Record<OpeningShape, string> = { rect: 'Straight', arch: 'Arched', round: 'Round' }
const STYLES: Record<WindowStyle, string> = { classic: 'Classic', modern: 'Thin' }
/** The title of a pane button the window is too narrow or short for (SPEC v21 rule P1). */
const TOO_NARROW = 'Too narrow for more panes'

interface ChoicesProps<Value> {
  label: string
  /** `never`: why it cannot be picked */
  choices: readonly { value: Value; name: string; never?: string }[]
  now: Shared<Value>
  onPick: (value: Value) => void
  /** counts, side by side in short buttons */
  counts?: true
}

/** One of a few, none of them lit where several differ. */
function Choices<Value extends string | number>({ label, choices, now, onPick, counts }: ChoicesProps<Value>) {
  const buttons = choices.map(({ value, name, never }) => (
    <OptionButton key={value} selected={!now.mixed && now.value === value} disabled={never !== undefined} title={never} onClick={() => onPick(value)}>
      {name}
    </OptionButton>
  ))
  return (
    <OptionGroup label={label}>
      {counts ? <div className="opening-counts">{buttons}</div> : buttons}
      {now.mixed ? <span>{MIXED}</span> : null}
    </OptionGroup>
  )
}

const named = <Value extends string>(values: readonly Value[], names: Record<Value, string>) => values.map((value) => ({ value, name: names[value] }))
const isDoor = ({ fill }: Pick<OpeningSpec, 'fill'>) => fill === 'door' || fill === 'doubleDoor'

function Panes({ glass, along, max }: { glass: readonly Opening[]; along: 'across' | 'down'; max: number }) {
  // What one of them has room for is offered: each draws no more than fit in it (panesShown).
  const most = Math.max(...glass.map((one) => paneLimits(one)[along]))
  const ids = glass.map(({ id }) => id)
  return (
    <Choices
      label={along === 'across' ? 'Panes across' : 'Panes down'}
      counts
      choices={Array.from({ length: max }, (_, i) => ({ value: i + 1, name: String(i + 1), ...(i + 1 > most && { never: TOO_NARROW }) }))}
      now={shared(glass, (one) => one.panes[along])}
      onPick={(count) => patchOpenings(ids, (own) => ({ panes: { ...own.panes, [along]: count } }))}
    />
  )
}

/** Outside or inside, where the wall has a room on one side alone (SPEC v12 rule 12); else which of its sides. */
type DepthName = 'outside' | 'inside' | OpeningDepth
const OUT_IN: readonly { value: DepthName; name: string }[] = [{ value: 'outside', name: 'Outside' }, { value: 'middle', name: 'Middle' }, { value: 'inside', name: 'Inside' }]
const SIDES: readonly { value: DepthName; name: string }[] = [{ value: 'left', name: 'Left' }, { value: 'middle', name: 'Middle' }, { value: 'right', name: 'Right' }]

const outsideOf = (doc: HouseDoc, { wallId }: Opening) => (doc.walls[wallId] ? outsideSide(doc, doc.walls[wallId]) : null)

function Depth({ openings }: { openings: readonly Opening[] }) {
  const doc = useHouse((s) => s.doc)
  // Several in walls of both sorts have their walls' own sides.
  const outIn = openings.every((one) => outsideOf(doc, one) !== null)
  const nameOf = (one: Opening): DepthName => {
    const depth = one.depth ?? 'middle'
    return !outIn || depth === 'middle' ? depth : depth === outsideOf(doc, one) ? 'outside' : 'inside'
  }
  const depthOf = (one: Opening, name: DepthName): OpeningDepth => {
    if (name !== 'outside' && name !== 'inside') return name
    const outside = outsideOf(doc, one)
    return outside === null ? 'middle' : name === 'outside' ? outside : opposite(outside)
  }
  const ids = openings.map(({ id }) => id)
  return <Choices label="Depth" choices={outIn ? OUT_IN : SIDES} now={shared(openings, nameOf)} onPick={(name) => setOpeningDepth(ids, (own) => depthOf(own, name))} />
}

/** The thickness of the glass, of those that have one: v34 (SPEC v34 rule 1): one bent along a curved wall draws no unit. */
function Thickness({ glass }: { glass: readonly Opening[] }) {
  const doc = useHouse((s) => s.doc)
  const flat = glass.filter((one) => doc.walls[one.wallId] && !(bendsWithWall(one) && arcOf(doc.walls[one.wallId]) !== null))
  const last = flat.at(-1)
  if (!last) return null
  const { value, mixed } = shared(flat, ({ unit }) => unit ?? THIN)
  const wall = doc.walls[last.wallId]
  // v34: the depth it is fitted to: its frame's, or v44 that of the shallowest of a corner window's chain (SPEC v44 F6).
  const deep = chainFitDepth(doc, last.id) ?? frameDepth(wall, last)
  // v57: in a sliding door its panel's; one that turns a corner is drawn as a corner window (SPEC v57 rule 39).
  const fitDepth = slidesIn(doc, wall, last) && chainOf(doc, last.id).length === 1 ? panelDepth(deep) : deep
  return <GlassUnitControls key={last.id} unit={value} mixed={mixed} frameDepth={fitDepth} onPick={(unit) => editOpeningUnit(flat.map(({ id }) => id), unit)} />
}

/** What only glass has. */
function GlassRest({ glass }: { glass: readonly Opening[] }) {
  const ids = glass.map(({ id }) => id)
  const glasses = glass.map(glassOfItem)
  // v25 (SPEC V9): low glass either slides or is fixed.
  const low = glass.filter(({ sill }) => sill <= STEP_UP)
  return (
    <>
      <Choices label="Frame" choices={named(WINDOW_STYLES, STYLES)} now={shared(glass, ({ style }) => style)} onPick={(style) => patchOpenings(ids, { style })} />
      <Panes glass={glass} along="across" max={PANES_ACROSS_MAX} />
      <Panes glass={glass} along="down" max={PANES_DOWN_MAX} />
      <GlassControls key={ids[ids.length - 1]} glass={glasses[glasses.length - 1]} mixed={differing(glasses)} onChange={(_glass, to) => editOpeningGlass(ids, to)} />
      <Thickness glass={glass} />
      {low.length > 0 ? (
        <Choices
          label="Opens"
          choices={[{ value: 'sliding', name: 'Sliding' }, { value: 'fixed', name: 'Fixed' }]}
          now={shared(low, (one) => (glassFixed(one) ? 'fixed' : 'sliding'))}
          onPick={(glazing) => editOpeningGlazing(low.map(({ id }) => id), glazing)}
        />
      ) : null}
    </>
  )
}

export function OpeningMore(which: Which) {
  const doc = useHouse((s) => s.doc)
  const openings = everyOf(which).flatMap((id) => (Object.hasOwn(doc.openings, id) ? [doc.openings[id]] : []))
  if (openings.length === 0) return null
  const ids = openings.map(({ id }) => id)
  const glass = openings.filter(({ fill }) => fill === 'glass')
  // v16: a door is never round (SPEC v16 rule 5).
  const shapes = named(OPENING_SHAPES, SHAPES).map((one) => (one.value === 'round' && openings.every(isDoor) ? { ...one, never: DOORS_ARE_RECT_OR_ARCH } : one))
  return (
    <>
      <Choices label="Filling" choices={named(OPENING_FILLS, FILLS)} now={shared(openings, ({ fill }) => fill)} onPick={(fill) => patchOpenings(ids, (own) => (own.fill === fill ? {} : { fill }))} />
      <Choices label="Shape" choices={shapes} now={shared(openings, openingShape)} onPick={(shape) => patchOpenings(ids, (own) => (openingShape(own) === shape ? {} : { shape }))} />
      {glass.length > 0 ? <GlassRest glass={glass} /> : null}
      <Depth openings={openings} />
    </>
  )
}
