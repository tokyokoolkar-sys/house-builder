// v55 (SPEC v55 rule 49): what the Railing tool lays next is kept in this browser.
import { describe, expect, it } from 'vitest'
import { FIRST_RAILING, pickedLook, readRailingSettings } from './railingSettings'

describe('readRailingSettings', () => {
  it('reads back what was kept, and starts with White classic, 1 m high', () => {
    expect(readRailingSettings(JSON.stringify({ look: 'plain-picket', height: 1.2 }))).toEqual({ look: 'plain-picket', height: 1.2 })
    expect(FIRST_RAILING).toEqual({ look: 'classic', height: 1 })
  })

  it('leaves out what says nothing sensible', () => {
    for (const text of [null, '', 'null', '[]', '7', '{', '{"look":"toString","height":"1"}']) expect(readRailingSettings(text)).toEqual(FIRST_RAILING)
    expect(readRailingSettings('{"look":"glass","height":40}')).toEqual({ look: 'glass', height: 1.5 })
  })
})

describe('pickedLook', () => {
  it('holds the height to the kind; a screen starts at its own', () => {
    expect(pickedLook({ look: 'plain-picket', height: 1.8 }, 'classic')).toEqual({ look: 'classic', height: 1.5 })
    expect(pickedLook({ look: 'classic', height: 1 }, 'plain-screen')).toEqual({ look: 'plain-screen', height: 2.4 })
    expect(pickedLook({ look: 'plain-screen', height: 3 }, 'plain-screen')).toEqual({ look: 'plain-screen', height: 3 })
  })
})
