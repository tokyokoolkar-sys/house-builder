// v57 (SPEC v57 rule 10): the names in the strip's head.
import { describe, expect, it } from 'vitest'
import { groupInView, leftForGroup, type Spot } from './jump'

const PICTURE = 136
/** Garden's: five grounds, four fences, 25 plants, four streets. */
const spots: Spot[] = [['Ground', 5], ['Fences', 4], ['Plants', 25], ['Street', 4]].flatMap(([group, count]) => Array.from({ length: Number(count) }, () => String(group))).map((group, i) => ({ group, middle: (i + 0.5) * PICTURE }))
const line = { left: 0, width: 1400, whole: spots.length * PICTURE }

describe('the group in view', () => {
  it('is the first at the start and the last at the end, however short', () => {
    expect(groupInView(spots, line)).toBe('Ground')
    expect(groupInView(spots, { ...line, left: line.whole - line.width })).toBe('Street')
  })

  it('is the one a press on its name goes to, for every group and every width', () => {
    for (const width of [700, 1000, 1400, 2400, 5000])
      for (const group of ['Ground', 'Fences', 'Plants', 'Street']) {
        const view = { ...line, width }
        const left = leftForGroup(spots, group, view)
        if (width > line.whole) expect(left).toBe(0)
        else {
          expect(left).toBeGreaterThanOrEqual(0)
          expect(left).toBeLessThanOrEqual(line.whole - width)
          expect(groupInView(spots, { ...view, left }), `${group} ${width}`).toBe(group)
          // And its first picture is whole in it.
          const first = spots.find((spot) => spot.group === group)!.middle
          expect(first - PICTURE / 2).toBeGreaterThanOrEqual(left - PICTURE / 2)
          expect(first + PICTURE / 2).toBeLessThanOrEqual(left + width + PICTURE / 2)
        }
      }
  })

  it('is none where all are seen at once', () => {
    expect(groupInView(spots, { ...line, width: line.whole })).toBeNull()
    expect(groupInView([], line)).toBeNull()
  })
})
