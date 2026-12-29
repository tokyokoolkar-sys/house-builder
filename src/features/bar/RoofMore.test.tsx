// What the bar has of a roof where that goes by the roof: its pictures, its colours, and which lines More has (SPEC v57 rules 9 and 19).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { DEFAULT_CEILING_FINISH, roofBeamsPart, roofCeilingPart } from '../../core/finishEdit'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { armDormer, newDormer } from '../roofs/dormerEdit'
import { DORMER_MISFIT } from '../roofs/dormers'
import { letGoDormer, takeDormer } from '../roofs/heldDormer'
import { barThing } from './barThing'
import { coloursOf } from './colours'
import { thingRecord } from './kinds'
import { pickChange } from './looks'
import { RoofMore } from './RoofMore'
import { markup, open } from './testBar'

const RECTANGLE = [
  { x: 0, z: 0 },
  { x: 8, z: 0 },
  { x: 8, z: 8 },
  { x: 0, z: 8 },
]
const EL = [RECTANGLE[0], RECTANGLE[1], { x: 8, z: 4 }, { x: 4, z: 4 }, { x: 4, z: 8 }, RECTANGLE[3]]

function select(patch: Partial<RoofShape> = {}): void {
  const doc = emptyDoc()
  const nodes = patch.nodes ?? RECTANGLE
  doc.roofs.r = {
    id: 'r',
    levelId: 'ground',
    nodes,
    bulges: nodes.map(() => 0),
    style: 'gable',
    pitchDeg: 45,
    pitchDegB: 45,
    ridgeAlongFirstEdge: true,
    overhangs: nodes.map(() => 0.3),
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: DEFAULT_FINISH.slopes(false),
    ends: DEFAULT_FINISH.ends(false),
    ...patch,
  }
  open(doc, { kind: 'roof', id: 'r' })
}
const doc = () => useHouse.getState().doc
const own = () => doc().roofs.r
const lines = () => [...markup(<RoofMore id="r" />).matchAll(/<legend>([^<]*)<\/legend>/g)].map(([, label]) => label)

beforeEach(() => {
  armDormer(null)
  letGoDormer()
})
afterEach(() => vi.restoreAllMocks())

describe('its pictures', () => {
  const refused = () => thingRecord('roof')!.pictures!.refused!(doc(), 'r')
  it('are all but the cone over a rectangle', () => {
    select()
    expect(refused()).toEqual({ looks: ['cone'], says: 'needs a round outline' })
  })

  it('are flat, hip and mansard over an L, and each reason says of which', () => {
    select({ style: 'flat', nodes: EL })
    expect(refused()!.looks).toEqual(['gable', 'shed', 'butterfly', 'cone'])
    expect(refused()!.says).toBe('Gable, Shed, Butterfly: needs 4 straight edges in a rectangle. Cone: needs a round outline')
  })
})

describe('its colours', () => {
  it.each([
    ['gable', ['Slopes', 'Ends']],
    ['flat', ['Slopes', 'Ends']],
    ['hip', ['Slopes']],
    ['mansard', ['Slopes']],
  ] as const)('of a %s: %s', (style, labels) => {
    select({ style })
    expect(coloursOf(doc(), barThing()!, {}).map(({ label }) => label)).toEqual(labels)
  })
})

describe('More', () => {
  it('has no size that stands on the roof', () => {
    select()
    expect(lines()).toEqual(['Ceiling', 'Beams', 'Dormers'])
    select({ style: 'mansard' })
    expect(lines()).toEqual(['Ceiling', 'Dormers'])
    select({ style: 'flat' })
    expect(lines()).toEqual(['Corners', 'Smooth blend', 'Railing'])
  })

  it('has the high side of a shed alone, the one it is lit', () => {
    select({ style: 'shed', highEdge: 2 })
    expect(lines()).toEqual(['High side', 'Ceiling', 'Beams', 'Dormers'])
    expect(markup(<RoofMore id="r" />)).toMatch(/aria-pressed="true"[^>]*>Edge 3</)
  })

  it('says how a new dormer is placed while its button is lit', () => {
    select()
    expect(markup(<RoofMore id="r" />)).not.toContain('Esc cancels')
    armDormer('r')
    expect(markup(<RoofMore id="r" />)).toMatch(/aria-pressed="true"[^>]*>New dormer<.*Esc cancels/)
  })

  it('draws the finish of a flat ceiling without a render loop', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    select({ ceiling: 'flat' })
    expect(markup(<RoofMore id="r" />)).toContain('Plaster')
    expect(errors.mock.calls.map((call) => String(call[0])).filter((said) => /cached|Maximum update depth/.test(said))).toEqual([])
  })
})

// A read gives the same object every time, or the picker draws without end (React's cached-snapshot error).
describe('the finishes in More are read the same way every time', () => {
  it('the ceiling, before and after one is picked', () => {
    select({ ceiling: 'flat' })
    const part = roofCeilingPart('r')
    expect(part.read(doc())).toBe(DEFAULT_CEILING_FINISH)
    select({ ceiling: 'flat', ceilingFinish: DEFAULT_FINISH.wall('stone') })
    expect(part.read(doc())).toBe(part.read(doc()))
  })

  it('the beams', () => {
    select({ beams: { spacing: 0.6, size: 0.08, finish: { kind: 'wood', color: 'sand' } } })
    const part = roofBeamsPart('r')
    expect(part.read(doc())).toBe(part.read(doc()))
  })
})

describe('the pictures of a dormer', () => {
  const held = (patch: Partial<RoofShape> = {}) => {
    select(patch)
    select({ ...patch, dormers: [newDormer(doc(), own(), { x: 3, z: 0.9 }, 'd')] })
    expect(takeDormer('r', 'd')).toBe(true)
  }
  const { pictures } = thingRecord('dormer')!

  it('change its style, and a shed comes down until it meets the roof', () => {
    held()
    pickChange(barThing()!, 'shed')
    expect(own().dormers![0].style).toBe('shed')
    expect(own().dormers![0].pitchDeg).toBeLessThan(45)
    pickChange(barThing()!, 'gable')
    expect(pictures!.of(doc(), 'r/d')).toBe('gable')
  })

  it('are grey where it would not fit, which a press says too', () => {
    // So flat a roof that no shed meets it at that height.
    held({ pitchDeg: 14, pitchDegB: 14 })
    const no = pictures!.refused!(doc(), 'r/d')
    expect(no).toEqual({ looks: expect.arrayContaining(['shed']), says: expect.stringContaining(DORMER_MISFIT) })
    pickChange(barThing()!, 'shed')
    expect([own().dormers![0].style, useUI.getState().toasts.map(({ message }) => message)]).toEqual(['gable', [DORMER_MISFIT]])
  })
})
