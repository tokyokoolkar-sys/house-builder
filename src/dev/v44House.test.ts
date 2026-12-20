// The v44 reference house (SPEC v44): every case of free windows once.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { docText, parseDoc } from '../core/save'
import { cornerPairs } from '../features/openings/corner'
import { openingLine } from '../features/openings/runLine'
import { standingOf, throughPieces } from '../features/openings/runs'
import { standingProblems } from '../features/openings/stand'
import { referenceHouses } from './referenceHouses'

describe('the v44 reference house', () => {
  const doc = referenceHouses().v44
  const openings = Object.values(doc.openings)
  const carriers = (id: string) => standingOf(doc, doc.openings[id]).carriers
  const byCarriers = (n: number) => openings.filter((o) => carriers(o.id).length === n)

  it('comes last, so the older ids stay', () => {
    expect(Object.keys(referenceHouses()).at(-1)).toBe('v44')
  })

  it('wraps a square room and a twelve-sided room in windows joined at all sixteen corners', () => {
    expect(cornerPairs(doc)).toHaveLength(4 + 12)
  })

  it('has a window across two joints, one across a curve, a door across a joint, and one through a floor', () => {
    expect(byCarriers(3).map((o) => o.width)).toEqual([5])
    const across = byCarriers(2)
    // The curved one is swept along the curve; the door and the window through the floor stand on one wall a storey.
    const curved = across.find((o) => o.width === 2 && carriers(o.id).every((c) => c.storey === 0))!
    expect(openingLine(doc, curved)!.straight).toBe(false)
    expect(across.filter((o) => o.fill === 'door')).toHaveLength(1)
    const through = across.find((o) => carriers(o.id).some((c) => c.storey === 1))!
    expect(through).toBeDefined()
    expect(throughPieces(doc, 'l1')).toHaveLength(1)
  })

  it('stacks three windows on one wall, and a window over a door, all standing; only the window past a free end is red', () => {
    const red = [...standingProblems(doc)]
    expect(red).toHaveLength(1)
    expect(doc.openings[red[0]]).toMatchObject({ width: 1.2 })
    const stacked = openings.filter((o) => o.width === 1)
    expect(new Set(stacked.map((o) => o.wallId)).size).toBe(1)
    expect(stacked).toHaveLength(3)
  })

  it('parses as a save, and is the file in reference/ read back', () => {
    expect(parseDoc(JSON.stringify(doc))).not.toBeInstanceOf(Error)
    const file = readFileSync(new URL('../../reference/v44.json', import.meta.url), 'utf8')
    expect(JSON.parse(file)).toEqual(JSON.parse(docText(doc, 2)))
  })
})
