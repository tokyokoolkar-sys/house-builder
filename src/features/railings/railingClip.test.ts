import { describe, expect, it } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { emptyDoc } from '../../core/doc'
import { isLotEmpty } from '../../core/bulldoze'
import { parseClip, copyText } from '../../core/clipboard'
import type { HouseDoc, Railing } from '../../core/types'
import { meetings } from '../../scene/walk/meets'

const railing: Railing = { id: 'r', levelId: GROUND_LEVEL_ID, nodes: [{ x: 0, z: 0 }, { x: 3, z: 0 }], kind: 'solid', height: 1.2, finish: { kind: 'metal', color: 'ink' } }

function withRailing(): HouseDoc {
  return { ...emptyDoc(), railings: { r: railing } }
}

describe('railings in the clipboard', () => {
  it('copies a railing and reads it back', () => {
    const doc = withRailing()
    const copy = copyText(doc, [{ kind: 'railing', id: 'r' }])
    expect(copy).not.toBeNull()
    const parsed = parseClip(copy!.text)
    expect(parsed && 'clip' in parsed).toBe(true)
    if (parsed && 'clip' in parsed) expect(parsed.clip.railings).toEqual([railing])
  })

  it('a lot with a railing on it is not empty', () => {
    expect(isLotEmpty(withRailing())).toBe(false)
    expect(isLotEmpty(emptyDoc())).toBe(true)
  })
})

describe('railings for the walker', () => {
  it('stops the walker along its line, from its foot to its top', () => {
    const { blockers } = meetings(withRailing())
    const tops = blockers.map((b) => b.top)
    expect(tops.filter((t) => Math.abs(t - 1.2) < 1e-9).length).toBeGreaterThan(0)
  })

  it('stops the walker at a stair handrail, one blocker a side a flight', () => {
    const stair = { id: 's', levelId: GROUND_LEVEL_ID, at: { x: 0, z: 0 }, dir: 0 as const, width: 0.9, finish: { kind: 'wood' as const, color: 'chalk' as const } }
    const bare = meetings({ ...emptyDoc(), stairs: { s: stair } }).blockers.length
    const both = meetings({ ...emptyDoc(), stairs: { s: { ...stair, handrail: 'both' as const } } }).blockers.length
    expect(both - bare).toBe(2)
  })

  it('lets the walker through a hidden railing', () => {
    const hidden = { ...railing, hidden: true as const }
    const { blockers } = meetings({ ...emptyDoc(), railings: { r: hidden } })
    expect(blockers.some((b) => Math.abs(b.top - 1.2) < 1e-9)).toBe(false)
  })
})
