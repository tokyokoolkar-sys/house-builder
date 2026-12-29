// v57 (SPEC v57 rules 9, 19 and 25): what the bar and More change on one roof or on several, one step to undo.
import { listOf, patched, type Ids } from '../../core/editEach'
import { useHouse } from '../../core/store'
import type { Follower, HouseDoc, Id, RoofShape, RoofStyle } from '../../core/types'
import { editRoofs, restyled, withHighEdge } from './edit'
import { withField } from './fields'
import { BEAM_STYLES, defaultBeams, withBeams, withCeiling } from './roofCeiling'
import { styleFits } from './roofGeometry'
import { ROOF_STYLE_CHOICES } from './styleChoices'

/** Why no picture changes the canopy along a wall. */
export const CANOPY_STYLE = 'It is a canopy along a wall: Flat and Shed are in More'

/** What it follows, where it does. */
export const roofFollower = (doc: HouseDoc, { follower }: RoofShape): Follower | undefined => (follower === undefined ? undefined : doc.followers?.[follower])

/** One that covers a room or a floor keeps the style chosen for it, drawn while that fits (SPEC v48 rule 17, v49 round 2 Q1). */
const keepsStyle = (follower: Follower | undefined): follower is Extract<Follower, { pair: 'floor-roof' | 'room-roof' }> =>
  follower?.pair === 'floor-roof' || follower?.pair === 'room-roof'

export function roofStyle(doc: HouseDoc, roof: RoofShape): RoofStyle {
  const follower = roofFollower(doc, roof)
  return keepsStyle(follower) ? (follower.style ?? 'flat') : roof.style
}

const NEEDS = new Map(ROOF_STYLE_CHOICES.map(({ style, needs }) => [style, needs]))

/** Why it cannot have this style on its outline; null when it can. */
export const styleNever = (roof: RoofShape, style: RoofStyle): string | null => (styleFits(style, roof.nodes, roof.bulges) ? null : (NEEDS.get(style) ?? 'does not fit'))

export function setRoofStyle(ids: Ids, style: RoofStyle): void {
  const { doc } = useHouse.getState()
  const chosen: Id[] = listOf(ids).flatMap((id) => {
    const roof = doc.roofs[id]
    const follower = roof && roofFollower(doc, roof)
    return keepsStyle(follower) && !styleNever(roof, style) && (follower.style ?? 'flat') !== style ? [follower.id] : []
  })
  const link = (draft: HouseDoc) => {
    for (const id of chosen) {
      const follower = draft.followers![id] as Extract<Follower, { pair: 'floor-roof' | 'room-roof' }>
      // Flat is the style left out, as a new follower's is.
      draft.followers![id] = patched(follower, { style: style === 'flat' ? undefined : style })
    }
  }
  editRoofs(
    'Change roof style',
    ids,
    (roof) => {
      const follower = roofFollower(doc, roof)
      if (follower && !keepsStyle(follower)) return CANOPY_STYLE
      // One that follows is drawn anew from the style chosen for it, in the same step.
      return styleNever(roof, style) ?? (follower ? roof : restyled(roof, style))
    },
    chosen.length > 0 ? link : undefined,
  )
}

export const setRoofCeiling = (ids: Ids, flat: boolean): void =>
  editRoofs(flat ? 'Make roof ceiling flat' : 'Make roof ceiling open', ids, (roof) => (roof.style === 'flat' ? roof : withCeiling(roof, flat)))

/** Beams stand only under an open ceiling of these styles (SPEC v17 rule 6). */
export const takesBeams = ({ style, ceiling }: RoofShape): boolean => ceiling !== 'flat' && BEAM_STYLES.includes(style)

export const setRoofBeams = (ids: Ids, on: boolean): void =>
  editRoofs(on ? 'Add roof beams' : 'Remove roof beams', ids, (roof) => (!takesBeams(roof) || (on && roof.beams) ? roof : withBeams(roof, on ? defaultBeams() : undefined)))

export const setBeam = (ids: Ids, what: 'spacing' | 'size', to: number): void =>
  editRoofs(`Change beam ${what}`, ids, (roof) => (roof.beams ? withBeams(roof, { ...roof.beams, [what]: to }) : roof))

/** The high side of a shed, by the number of its edge (SPEC v15 rule 13). */
export const setHighSide = (ids: Ids, edge: number): void => editRoofs('Change roof high side', ids, (roof) => (roof.style === 'shed' ? withHighEdge(roof, edge) : roof))

export type PlainSize = 'overhang' | 'slabThickness' | 'pitchDeg'
const STEPS: Record<PlainSize, string> = { overhang: 'overhang', slabThickness: 'thickness', pitchDeg: 'pitch' }

/** A size of one that has no handle for it, as its card's field set it: an overhang is that of every edge then. */
export const setRoofSize = (ids: Ids, size: PlainSize, to: number): void =>
  editRoofs(`Change roof ${STEPS[size]}`, ids, (roof) => (size === 'overhang' ? roof.nodes.reduce((own, _, edge) => withField(own, size, to, edge), roof) : withField(roof, size, to, 0)))
