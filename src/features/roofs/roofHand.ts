// v57 (SPEC v57 rules 8 and 9): the roof in the hand: the picture taken last, and how steep it is, how far it reaches, how thick and how high it
// lies, what it wears and its round corners as they were used last, kept in this browser.
import { asInHouse, changedOf, keep, keptText, keptValue, onHandChange } from '../../core/kept'
import type { RoofShape, RoofStyle } from '../../core/types'
import { useUI, type RoofSettings } from '../../core/ui'
import { ROOF_PICTURES } from '../bar/partPictures'
import { sameFinish } from '../catalog/catalogRules'
import { FIELD_RULES, type FieldKey } from './fields'
import { classOf, type RoofFinishes } from './room'
import { roofFollower } from './roofSettings'

export const ROOF_KEY = 'house-builder:roof'

type State = ReturnType<typeof useUI.getState>
export type KeptRoof = Pick<State, 'roofStyle' | 'roofPitchDeg' | 'roofPitchDegB' | 'roofSettings' | 'roofDrawSmooth'>
const keptOf = ({ roofStyle, roofPitchDeg, roofPitchDegB, roofSettings, roofDrawSmooth }: State): KeptRoof => ({ roofStyle, roofPitchDeg, roofPitchDegB, roofSettings, roofDrawSmooth })

const SQUARE = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }]

function readFinishes(value: unknown): RoofFinishes | undefined {
  const { slopes, ends } = (value ?? {}) as Partial<RoofFinishes>
  if (!slopes || !ends) return undefined
  const roof = { id: 'r', nodes: SQUARE, bulges: [0, 0, 0, 0], style: 'flat', pitchDeg: 35, pitchDegB: 35, ridgeAlongFirstEdge: true, overhangs: [0, 0, 0, 0], baseOffset: 0, slabThickness: 0.2, slopes, ends }
  return asInHouse(
    (doc) => void (doc.roofs.r = { ...roof, levelId: doc.levels[0].id } as RoofShape),
    ({ roofs: { r } }) => r && { slopes: r.slopes, ends: r.ends },
  )
}

/** What was kept, field by field: one that says nothing sensible is as at the very first. */
export function readRoofHand(text: string | null): KeptRoof {
  const first = keptOf(useUI.getInitialState())
  const kept = keptValue(text) ?? {}
  const settings = (kept.roofSettings ?? {}) as Partial<Record<string, unknown>>
  const size = (value: unknown, field: FieldKey, otherwise: number) => {
    const { min, max } = FIELD_RULES[field]
    return typeof value === 'number' && value >= min && value <= max ? value : otherwise
  }
  const worn = (settings.finishes ?? {}) as Partial<Record<string, unknown>>
  const [flat, pitched] = [readFinishes(worn.flat), readFinishes(worn.pitched)]
  return {
    roofStyle: ROOF_PICTURES.find(({ look }) => look === kept.roofStyle)?.look ?? first.roofStyle,
    roofPitchDeg: size(kept.roofPitchDeg, 'pitchDeg', first.roofPitchDeg),
    roofPitchDegB: size(kept.roofPitchDegB, 'pitchDegB', first.roofPitchDegB),
    roofSettings: {
      overhang: size(settings.overhang, 'overhang', first.roofSettings.overhang),
      baseOffset: size(settings.baseOffset, 'baseOffset', first.roofSettings.baseOffset),
      slabThickness: size(settings.slabThickness, 'slabThickness', first.roofSettings.slabThickness),
      ...(flat || pitched ? { finishes: { ...(flat ? { flat } : {}), ...(pitched ? { pitched } : {}) } } : {}),
    },
    roofDrawSmooth: kept.roofDrawSmooth === true,
  }
}

useUI.setState(readRoofHand(keptText(ROOF_KEY)))

useUI.subscribe((now, was) => {
  const [next, last] = [keptOf(now), keptOf(was)]
  if ((Object.keys(next) as (keyof KeptRoof)[]).some((field) => next[field] !== last[field])) keep(ROOF_KEY, next)
})

/** All of its corners round or none: with only some of them it says nothing of the next. */
const roundOf = ({ nodes, smooth }: RoofShape): boolean | null => (nodes.every((_, i) => smooth?.[i]) ? true : smooth?.some(Boolean) ? null : false)

/** The same numbers in other places, as a mirror leaves them: none of them was given by hand. */
const reordered = (now: readonly number[], was: readonly number[]) => now.toSorted().join() === was.toSorted().join()

// Its style is the picture's to say, and what comes with another style is no hand's. A canopy is its wall's.
onHandChange((doc, last) => {
  const heard: Partial<RoofSettings> = {}
  const next: Partial<KeptRoof> = {}
  for (const [roof, was] of changedOf(doc.roofs, last.roofs)) {
    if (roof.style !== was.style || roofFollower(doc, roof)?.pair === 'wall-roof') continue
    // A mansard starts at slopes of its own (newRoof), which no other style could have.
    if (roof.style !== 'mansard' && !reordered([roof.pitchDeg, roof.pitchDegB], [was.pitchDeg, was.pitchDegB])) {
      if (roof.pitchDeg !== was.pitchDeg) next.roofPitchDeg = roof.pitchDeg
      if (roof.pitchDegB !== was.pitchDegB) next.roofPitchDegB = roof.pitchDegB
    }
    // The edge that was pulled says it for every edge of the next.
    const given = roof.overhangs.length === was.overhangs.length && !reordered(roof.overhangs, was.overhangs)
    const pulled = given ? roof.overhangs.findLast((to, i) => to !== was.overhangs[i]) : undefined
    if (pulled !== undefined) heard.overhang = pulled
    if (roof.baseOffset !== was.baseOffset) heard.baseOffset = roof.baseOffset
    if (roof.slabThickness !== was.slabThickness) heard.slabThickness = roof.slabThickness
    if (!sameFinish(roof.slopes, was.slopes) || !sameFinish(roof.ends, was.ends))
      heard.finishes = { ...useUI.getState().roofSettings.finishes, ...heard.finishes, [classOf(roof.style)]: structuredClone({ slopes: roof.slopes, ends: roof.ends }) }
    const round = roundOf(roof)
    if (roof.style === 'flat' && roof.nodes.length === was.nodes.length && round !== null && round !== roundOf(was)) next.roofDrawSmooth = round
  }
  if (Object.keys(heard).length > 0) next.roofSettings = { ...useUI.getState().roofSettings, ...heard }
  if (Object.keys(next).length > 0) useUI.setState(next)
})

/** A picture under "New roof": the next one is that. */
export const pickRoof = (style: RoofStyle): void => useUI.getState().setRoofStyle(style)
