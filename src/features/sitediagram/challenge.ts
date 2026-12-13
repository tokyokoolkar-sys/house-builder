// v23 (SPEC v23 D2): a new challenge: an empty lot with a seeded street and wind, and the brief its card shows. Pure:
// the random source is passed in, so the tests fix it.
import { DEFAULT_SITE } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import type { HouseDoc, StreetSide } from '../../core/types'
import { compassName, DECEMBER_SOLSTICE, JUNE_SOLSTICE, sunriseSunset } from './bearings'

const SIDES: readonly StreetSide[] = ['top', 'right', 'bottom', 'left']
const SIDE_NAMES: Record<StreetSide, string> = { top: 'Top', right: 'Right', bottom: 'Bottom', left: 'Left' }

/** One side (60 percent) or two adjacent sides (40 percent, a corner), the first side seeded. */
export function challengeStreets(random: () => number): StreetSide[] {
  const start = Math.floor(random() * SIDES.length)
  if (random() < 0.6) return [SIDES[start]]
  return [SIDES[start], SIDES[(start + 1) % SIDES.length]]
}

/** An empty lot (the default lot and site, latitude 35, north 0) with a street: its sides, a seed and a wind from one of the eight bearings. */
export function challengeDoc(random: () => number = Math.random): HouseDoc {
  const streets = challengeStreets(random)
  const seed = Math.floor(random() * 2_147_483_647)
  const wind = 45 * Math.floor(random() * 8)
  return { ...emptyDoc(), site: { ...DEFAULT_SITE, context: { streets, seed, wind } } }
}

const metres = (value: number) => String(Number(value.toFixed(2)))

/**
 * The brief's lines (SPEC v23 D2): the lot, the street's sides, the wind, the sun's rise and set in June and December
 * (compass bearings, true north), and the one piece of advice. No score.
 */
export function briefLines(doc: HouseDoc): string[] {
  const { lot, site } = doc
  const context = site.context
  const lines = [`Lot: ${metres(lot.w)} x ${metres(lot.d)} m`]
  lines.push(context ? `Street: ${context.streets.map((side) => SIDE_NAMES[side]).join(' and ')}` : 'Street: none')
  if (context) lines.push(`Wind from ${compassName(context.wind, 8)}`)
  const june = sunriseSunset(site.latitude, JUNE_SOLSTICE)
  const december = sunriseSunset(site.latitude, DECEMBER_SOLSTICE)
  if (june && december) {
    const at = (bearing: number) => compassName(bearing, 16)
    lines.push(
      `Sun, true north: sunrise ${at(june.sunrise)} in June, ${at(december.sunrise)} in December; sunset ${at(june.sunset)} in June, ${at(december.sunset)} in December.`,
    )
  }
  lines.push('Keep it simple: plain forms that fit the street.')
  return lines
}
