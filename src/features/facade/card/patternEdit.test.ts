import { beforeEach, describe, expect, it } from 'vitest'
import { FACADE_DRIVER_KINDS } from '../../../core/constants'
import { patternLimits } from '../../../core/facadePattern'
import { useHouse } from '../../../core/store'
import type { FacadePattern } from '../../../core/types'
import { docWith } from '../../walls/testDocs'
import {
  addRule,
  editPattern,
  moveRule,
  newDriver,
  nextSeed,
  NO_IMAGE,
  removeRule,
  setFacadeKind,
  setFacadePreset,
  startingBand,
  withAtOpenings,
  withBand,
  withBandEdge,
  withDriver,
  withDriverKind,
  withFit,
  withNumber,
  withRule,
  type PatternChange,
} from '../facadeEdit'

const FACE = { length: 4, height: 3 }
const house = () => useHouse.getState()
const layer = () => house().doc.walls.w.facade?.left
const pattern = () => layer()!.pattern!

beforeEach(() => {
  useHouse.getState().load(docWith({ w: [0, 0, 4, 0] }))
})

/** Runs an edit and checks it was exactly one undo step, which undo takes back. */
function oneStep(run: () => boolean, label?: string) {
  const before = house().doc
  const steps = house().past.length
  expect(run()).toBe(true)
  expect(house().past.length).toBe(steps + 1)
  if (label) expect(house().past.at(-1)?.label).toBe(label)
  const after = house().doc
  house().undo()
  expect(house().doc).toEqual(before)
  house().redo()
  expect(house().doc).toEqual(after)
}

describe('picking a preset (SPEC v36 rule 10)', () => {
  it('replaces the side with the preset in one undo step, named after it', () => {
    oneStep(() => setFacadePreset('w', 'left', 'Sawtooth'), 'Facade: Sawtooth')
    expect(layer()?.kind).toBe('pattern')
    expect(pattern().preset).toBe('Sawtooth')
    oneStep(() => setFacadePreset('w', 'left', 'Glass blocks'), 'Facade: Glass blocks')
    expect(pattern().preset).toBe('Glass blocks')
    expect(house().doc.walls.w.facade?.right).toBeUndefined()
  })

  it('picking the same preset again over an untouched layer commits nothing', () => {
    setFacadePreset('w', 'left', 'Fins')
    const steps = house().past.length
    expect(setFacadePreset('w', 'left', 'Fins')).toBe(false)
    expect(house().past.length).toBe(steps)
  })

  it('an old kind gives today\'s layer, with no pattern left on it', () => {
    setFacadePreset('w', 'left', 'Wave')
    oneStep(() => setFacadePreset('w', 'left', 'Louvres ↕'), 'Facade')
    expect(layer()).toMatchObject({ kind: 'louvreV' })
    expect(layer()?.pattern).toBeUndefined()
    oneStep(() => setFacadeKind('w', 'left', null))
    expect(house().doc.walls.w.facade).toBeUndefined()
  })

  it('an unknown name does nothing', () => {
    expect(setFacadePreset('w', 'left', 'Voronoi')).toBe(false)
  })
})

describe('the pattern card\'s edits (SPEC v36 rule 11)', () => {
  beforeEach(() => {
    setFacadePreset('w', 'left', 'Stack')
  })

  const edits: [string, PatternChange, (p: FacadePattern) => unknown, unknown][] = [
    ['fit', withFit('count'), (p) => p.fit, 'count'],
    ['count', withNumber('countX', 12), (p) => p.countX, 12],
    ['joint', withNumber('jointX', 0.01), (p) => p.jointX, 0.01],
    ['row offset', withNumber('rowOffset', 0.25), (p) => p.rowOffset, 0.25],
    ['column offset', withNumber('colOffset', 0.5), (p) => p.colOffset, 0.5],
    ['offset', withNumber('offsetY', -0.3), (p) => p.offsetY, -0.3],
    ['at openings', withAtOpenings('cut'), (p) => p.atOpenings, 'cut'],
    ['band', withBand(startingBand(FACE)), (p) => p.band, { x0: 0, x1: 4, y0: 0, y1: 3 }],
    ['rule', addRule('push', FACE), (p) => p.rules.length, 1],
  ]
  it.each(edits)('%s is one undo step', (_, change, read, value) => {
    oneStep(() => editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Facade edit', change), 'Facade edit')
    expect(read(pattern())).toEqual(value)
  })

  it('a change that changes nothing, or a side with no pattern, commits nothing', () => {
    const steps = house().past.length
    expect(editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Facade fit', withFit('stretch'))).toBe(false)
    expect(editPattern({ kind: 'wall', wallId: 'w', side: 'right' }, 'Facade fit', withFit('count'))).toBe(false)
    expect(house().past.length).toBe(steps)
  })

  it('pulls a typed number into its limits', () => {
    editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Facade joint', withNumber('jointX', 3))
    expect(pattern().jointX).toBe(0.5)
    editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Facade count', withNumber('countX', 12.6))
    expect(pattern().countX).toBe(13)
  })

  it('the band goes back to the whole face, and an edge moves alone', () => {
    editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Facade band', withBand(startingBand(FACE)))
    editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Facade band', withBandEdge('y0', 1.2))
    expect(pattern().band).toEqual({ x0: 0, x1: 4, y0: 1.2, y1: 3 })
    editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Facade band', withBand(null))
    expect(pattern().band).toBeUndefined()
  })
})

describe('the rule stack (SPEC v36 rule 11)', () => {
  const base = (): FacadePattern => {
    setFacadePreset('w', 'left', 'Stack')
    for (const property of ['push', 'turn', 'omit'] as const) editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Add facade rule', addRule(property, FACE))
    return pattern()
  }

  it('adds at the end with the property\'s starting range, removes and reorders', () => {
    const p = base()
    expect(p.rules.map((r) => r.property)).toEqual(['push', 'turn', 'omit'])
    expect(p.rules[0]).toMatchObject({ min: 0, max: 0.05, ease: 'linear', driver: { kind: 'wave' } })
    expect(moveRule(0, 1)(p).rules.map((r) => r.property)).toEqual(['turn', 'push', 'omit'])
    expect(moveRule(2, -1)(p).rules.map((r) => r.property)).toEqual(['push', 'omit', 'turn'])
    expect(moveRule(0, -1)(p)).toBe(p)
    expect(moveRule(2, 1)(p)).toBe(p)
    expect(removeRule(1)(p).rules.map((r) => r.property)).toEqual(['push', 'omit'])
  })

  it('each stack edit is one undo step', () => {
    base()
    oneStep(() => editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Move facade rule', moveRule(0, 1)))
    oneStep(() => editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Remove facade rule', removeRule(2)))
    oneStep(() => editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Facade rule ease', withRule(0, { ease: 'step' })))
    oneStep(() => editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Facade rule max', withRule(0, { max: 0.03 })))
    oneStep(() => editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Facade rule driver', withDriverKind(0, 'noise', FACE)))
    oneStep(() => editPattern({ kind: 'wall', wallId: 'w', side: 'left' }, 'Facade rule driver', withDriver(0, { kind: 'noise', scale: 2, seed: 7 })))
  })

  it('a new property takes its own range; a new driver kind its starting numbers', () => {
    const p = base()
    expect(withRule(0, { property: 'size' })(p).rules[0]).toMatchObject({ property: 'size', min: 1, max: 1.5 })
    expect(withDriverKind(0, 'point', FACE)(p).rules[0].driver).toEqual({ kind: 'point', x: 2, y: 1.5, radius: 1 })
    expect(withDriverKind(0, 'wave', FACE)(p)).toBe(p)
  })

  it('every driver kind starts valid, so the save keeps it (an image starts as one black pixel)', () => {
    for (const kind of FACADE_DRIVER_KINDS) {
      const p = { ...base(), rules: [{ property: 'push' as const, driver: newDriver(kind, FACE), min: 0, max: 0.05, ease: 'linear' as const }] }
      expect(patternLimits(p).rules).toHaveLength(1)
    }
    expect(newDriver('image', FACE)).toEqual(NO_IMAGE)
  })

  it('"New seed" gives a new seed, the same one each time from the same seed', () => {
    expect(nextSeed(1)).not.toBe(1)
    expect(nextSeed(1)).toBe(nextSeed(1))
    expect(nextSeed(nextSeed(1))).not.toBe(nextSeed(1))
    expect(Number.isInteger(nextSeed(123456))).toBe(true)
  })
})
