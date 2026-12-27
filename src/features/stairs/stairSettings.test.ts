// What the stair tool places next: what it remembers, what it reads back, and the whole new stair (SPEC v55 rules 21 and 35).
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_FINISH } from '../../core/finishes'
import { STYLE_COLOURS } from '../../core/stairStyles'
import { useHouse } from '../../core/store'
import type { FloorShape, Stair } from '../../core/types'
import { saveShaped, setStairHandrail, setStairRailing, setStairStyle } from './stairEdit'
import { FIRST_STAIR, newStair, readStairSettings, rememberStair, useStairSettings } from './stairSettings'

const place = { id: 'n', levelId: 'ground', at: { x: 0, z: 0 }, dir: 0 as const, width: 1 }
const stair: Stair = { ...place, id: 's', finish: DEFAULT_FINISH.stair() }

beforeEach(() => useStairSettings.setState(FIRST_STAIR, true))

describe('the new stair', () => {
  it('is White classic, 1 m, straight, its handrails and its railing by themselves', () => {
    expect(useStairSettings.getInitialState()).toEqual(FIRST_STAIR)
    const first = newStair(emptyDoc(), place, FIRST_STAIR)
    expect(first).toMatchObject({ style: 'classic', width: 1, handrail: 'auto', railing: true, frame: STYLE_COLOURS.classic.frame })
    // Without `bends` and kind: its card can still make a spiral of it.
    expect(first).not.toHaveProperty('bends')
    expect(first).not.toHaveProperty('kind')
  })

  it('stands as it would: on the platform under its foot, with as many landings as a lower storey has steps for', () => {
    const doc = emptyDoc()
    doc.levels[0].height = 2.4
    const nodes = [{ x: -1, z: -1 }, { x: 0.5, z: -1 }, { x: 0.5, z: 1 }, { x: -1, z: 1 }]
    doc.floors.p = { id: 'p', levelId: 'ground', nodes, height: 1.4, finish: DEFAULT_FINISH.floor(), sideFinish: DEFAULT_FINISH.wall('chalk') } as FloorShape
    const bends = [5, 5, 5].map((steps) => ({ steps, turn: 'left' as const }))
    const low = newStair(doc, place, { width: 1, bends })
    expect(low.base).toBe(1.4)
    // 1.2 m is 6 or 7 steps: at 2 a flight three landings do not fit them, and those that do have fewer steps than asked.
    expect(low.bends!.length).toBeLessThan(3)
    expect(newStair(emptyDoc(), place, { width: 1, bends }).bends).toEqual(bends)
  })
})

describe('what it remembers (rule 35)', () => {
  it('the style, width, shape and going of the last stair changed, and not a handrail or a railing switched off', () => {
    const doc = emptyDoc()
    doc.stairs.s = stair
    useHouse.getState().load(doc)
    setStairStyle('s', 'glass')
    saveShaped({ ...useHouse.getState().doc.stairs.s, width: 1.2, going: 0.25, bends: [{ steps: 9, turn: 'right' }] })
    setStairHandrail('s', 'none')
    setStairRailing('s', false)
    expect(useStairSettings.getState()).toEqual({ style: 'glass', width: 1.2, going: 0.25, bends: [{ steps: 9, turn: 'right' }], kind: undefined, turn: undefined, split: undefined })
    expect(newStair(doc, place, useStairSettings.getState())).toMatchObject({ style: 'glass', going: 0.25, bends: [{ steps: 9, turn: 'right' }], handrail: 'auto', railing: true })
  })

  it('comes back as it was kept: Plain, an old U, a spiral with its landings put by', () => {
    for (const patch of [{}, { kind: 'u' as const, turn: 'right' as const, split: 6 }, { kind: 'spiral' as const, turn: 'left' as const, bends: [{ steps: 4, turn: 'left' as const, half: true as const }] }]) {
      rememberStair({ ...stair, ...patch })
      const kept = useStairSettings.getState()
      expect(readStairSettings(JSON.stringify(kept))).toEqual(JSON.parse(JSON.stringify(kept)))
    }
    expect(readStairSettings(JSON.stringify({ width: 1 })).style).toBeUndefined()
  })

  it('leaves out what makes no sense, and starts afresh from nothing', () => {
    for (const text of [null, '', '{', '7', 'null', '[]', '[1,2]', '"x"']) expect(readStairSettings(text)).toEqual(FIRST_STAIR)
    expect(readStairSettings('{"style":"gold","width":9,"kind":"ramp","turn":"up","split":1,"bends":[{"steps":1,"turn":"left"}],"going":2}')).toEqual({ width: 1 })
    expect(readStairSettings('{"style":"toString","bends":"x"}')).toEqual({ width: 1 })
  })
})
