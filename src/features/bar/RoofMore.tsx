// v57 (SPEC v57 rule 19): what More has of roofs: the ceiling under a pitched one and its beams, the high side of a shed, a new dormer,
// the room under it, corners and railings of a flat one. Its sizes stand on it; one that has no handle for a size has that here.
import { useEffect, useMemo } from 'react'
import { BEAM_SIZE_MAX, BEAM_SIZE_MIN, BEAM_SPACING_MAX, BEAM_SPACING_MIN } from '../../core/constants'
import { shared } from '../../core/editEach'
import { partsAsOne, roofBeamsPart, roofCeilingPart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { HouseDoc, RoofShape } from '../../core/types'
import { FinishPicker } from '../../hud/FinishPicker'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { METRE_STEPS, type ValueRule } from '../../scene/arrowMath'
import { sizeText, thinText } from '../../scene/typedSize'
import { RailingOnFreeEdges } from '../railings/RailingOnFreeEdges'
import { armDormer, useDormerPlacing } from '../roofs/dormerEdit'
import { roofFaces } from '../roofs/dormers'
import { degrees, overhangRule, PITCH_RULE, THICKNESS_RULE } from '../roofs/fields'
import { roofFollower, setBeam, setHighSide, setRoofBeams, setRoofCeiling, setRoofSize, takesBeams, type PlainSize } from '../roofs/roofSettings'
import { commitLinked, followRoomFor } from '../roofs/roomRoofs'
import { Choices } from './Choices'
import { CornersMore } from './CornersMore'
import { everyOf, type Which } from './kinds/record'

interface Of {
  roofs: readonly RoofShape[]
}
const idsOf = (roofs: readonly RoofShape[]) => roofs.map(({ id }) => id)

const SPACING = { min: BEAM_SPACING_MIN, max: BEAM_SPACING_MAX, step: METRE_STEPS.step }
/** a centimetre finer than the spacing's */
const SIZE = { min: BEAM_SIZE_MIN, max: BEAM_SIZE_MAX, step: 0.01 }
const BEAM_SIZES = [
  { what: 'spacing', label: 'Beam spacing', rule: SPACING, format: sizeText },
  { what: 'size', label: 'Beam size', rule: SIZE, format: thinText },
] as const

function Beams({ roofs }: Of) {
  const own = roofs.flatMap(({ beams }) => beams ?? [])
  const beamed = idsOf(roofs.filter(({ beams }) => beams))
  return (
    <>
      <Choices
        label="Beams"
        choices={[{ value: 'off', name: 'Off' }, { value: 'on', name: 'On' }]}
        now={shared(roofs, ({ beams }) => (beams ? 'on' : 'off'))}
        onPick={(beams) => setRoofBeams(idsOf(roofs), beams === 'on')}
      />
      {own.length > 0 ? (
        <>
          {BEAM_SIZES.map(({ what, label, rule, format }) => (
            <OptionGroup key={what} label={label}>
              <NumberField label={label} {...shared(own, (beams) => beams[what])} rule={rule} format={format} onCommit={(to) => setBeam(beamed, what, to)} />
            </OptionGroup>
          ))}
          <FinishPicker key={beamed.join()} parts={[{ key: 'beams', label: 'Beams', part: partsAsOne(beamed.map(roofBeamsPart)) }]} />
        </>
      ) : null}
    </>
  )
}

/** Of pitched ones: a flat roof is its own ceiling. */
function Ceiling({ roofs }: Of) {
  const flat = idsOf(roofs.filter(({ ceiling }) => ceiling === 'flat'))
  const open = roofs.filter(takesBeams)
  return (
    <>
      <Choices
        label="Ceiling"
        choices={[{ value: 'open', name: 'Open' }, { value: 'flat', name: 'Flat' }]}
        now={shared(roofs, ({ ceiling }) => ceiling ?? 'open')}
        onPick={(ceiling) => setRoofCeiling(idsOf(roofs), ceiling === 'flat')}
      />
      {flat.length > 0 ? <FinishPicker key={flat.join()} parts={[{ key: 'ceiling', label: 'Ceiling', part: partsAsOne(flat.map(roofCeilingPart)) }]} /> : null}
      {open.length > 0 ? <Beams roofs={open} /> : null}
    </>
  )
}

/** Pressed, the next click on the roof puts one there; pressed again, Esc and leaving More give that up. */
function NewDormer({ id }: { id: string }) {
  const armed = useDormerPlacing((s) => s.roofId === id)
  useEffect(() => {
    if (!armed) return
    // Before anything else hears it.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopImmediatePropagation()
      event.preventDefault()
      armDormer(null)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [armed])
  useEffect(() => () => armDormer(null), [])
  return (
    <>
      <OptionGroup label="Dormers">
        <OptionButton selected={armed} onClick={() => armDormer(armed ? null : id)}>
          New dormer
        </OptionButton>
      </OptionGroup>
      {armed ? <p className="bar-said">Click the roof where the dormer's front goes. Esc cancels.</p> : null}
    </>
  )
}

/** One that sits exactly on a room may follow it, offered only where that leaves the roof as it is (v49 round 2 Q2). */
function FollowRoom({ doc, roof }: { doc: HouseDoc; roof: RoofShape }) {
  const offer = useMemo(() => followRoomFor(doc, roof), [doc, roof])
  if (!offer) return null
  return (
    <OptionGroup label="Room">
      <OptionButton selected={false} onClick={() => commitLinked('Follow: Room', offer)}>
        Follow room
      </OptionButton>
    </OptionGroup>
  )
}

interface Field {
  label: string
  rule: (roof: RoofShape) => ValueRule
  format: (value: number) => string
}
const FIELDS: Record<PlainSize, Field> = {
  overhang: { label: 'Overhang', rule: ({ style }) => overhangRule(style), format: sizeText },
  slabThickness: { label: 'Thickness', rule: () => THICKNESS_RULE, format: thinText },
  pitchDeg: { label: 'Slope', rule: () => PITCH_RULE, format: degrees },
}

/** The size that stands on no handle: a canopy along a wall has none at all, a floor's roof none for its overhang, one all round (SPEC v48 rules 6 and 17). */
function handleless(doc: HouseDoc, roof: RoofShape): PlainSize | null {
  const pair = roofFollower(doc, roof)?.pair
  if (pair === 'wall-roof') return roof.style === 'flat' ? 'slabThickness' : 'pitchDeg'
  return pair === 'floor-roof' ? 'overhang' : null
}

function Size({ size, roofs }: Of & { size: PlainSize }) {
  if (roofs.length === 0) return null
  const { label, rule, format } = FIELDS[size]
  return (
    <OptionGroup label={label}>
      <NumberField
        label={label}
        {...shared(roofs, (roof) => (size === 'overhang' ? (roof.overhangs[0] ?? 0) : roof[size]))}
        rule={rule(roofs[roofs.length - 1])}
        format={format}
        onCommit={(to) => setRoofSize(idsOf(roofs), size, to)}
      />
    </OptionGroup>
  )
}

export function RoofMore(which: Which) {
  const doc = useHouse((s) => s.doc)
  const { id, ids } = which
  const roofs = useMemo(() => everyOf({ id, ids }).flatMap((one) => (Object.hasOwn(doc.roofs, one) ? doc.roofs[one] : [])), [doc, id, ids])
  if (roofs.length === 0) return null
  const alone = roofs.length === 1 ? roofs[0] : null
  const flat = roofs.filter(({ style }) => style === 'flat')
  const pitched = roofs.filter(({ style }) => style !== 'flat')
  // The outline of one that follows is its source's, and so is the high side of a canopy (SPEC v48 rule 5).
  const sheds = roofs.filter((roof) => roof.style === 'shed' && roofFollower(doc, roof)?.pair !== 'wall-roof')
  const free = roofs.filter((roof) => !roofFollower(doc, roof))
  return (
    <>
      {(Object.keys(FIELDS) as PlainSize[]).map((size) => (
        <Size key={size} size={size} roofs={roofs.filter((roof) => handleless(doc, roof) === size)} />
      ))}
      {sheds.length > 0 ? (
        <Choices
          label="High side"
          choices={sheds[0].nodes.map((_, edge) => ({ value: edge, name: `Edge ${edge + 1}` }))}
          now={shared(sheds, ({ highEdge }) => highEdge ?? 0)}
          onPick={(edge) => setHighSide(idsOf(sheds), edge)}
        />
      ) : null}
      {pitched.length > 0 ? <Ceiling roofs={pitched} /> : null}
      {alone && roofFaces(alone).length > 0 ? <NewDormer id={alone.id} /> : null}
      <CornersMore kind="roof" parts={free.filter(({ style }) => style === 'flat')} />
      {flat.length > 0 ? <RailingOnFreeEdges kind="roof" ids={idsOf(flat)} /> : null}
      {alone && free.length > 0 ? <FollowRoom doc={doc} roof={alone} /> : null}
    </>
  )
}
