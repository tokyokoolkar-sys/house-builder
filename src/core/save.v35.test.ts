// v55 (save v35, SPEC v55 rules 1, 2, 10, 11, 14, 15): stairs' landings, styles and "auto" handrails in the file, and through
// everything that carries a stair about: mirror, copy, duplicate, parts and repeats.
import { beforeEach, describe, expect, it } from 'vitest'
import { savePart, useParts } from '../features/repeat/parts'
import { expandRepeats } from '../features/repeat/expand'
import { copyText, parseClip } from './clipboard'
import { emptyDoc } from './doc'
import { DEFAULT_FINISH } from './finishes'
import { extractGroup, insertClip, type Placement } from './group'
import { docText, parseDoc } from './save'
import { keepHead, stairFootprint, withBends } from './stairs'
import { styledRailing, styledStair, styledVoid } from './stairStyles'
import type { HouseDoc, Railing, Stair, Void } from './types'

type Raw = Record<string, unknown>
const read = (value: unknown): HouseDoc => {
  const doc = parseDoc(JSON.stringify(value))
  if (doc instanceof Error) throw doc
  return doc
}

const plain: Stair = { id: 's', levelId: 'ground', at: { x: 0, z: 0 }, dir: 0, width: 1, finish: DEFAULT_FINISH.stair() }
const bent: Stair = {
  ...styledStair(plain, 'steelWood'),
  handrail: 'auto',
  picked: { frame: true },
  bends: [
    { steps: 5, turn: 'right' },
    { steps: 6, turn: 'left', half: true },
    { steps: 3, turn: 'right', half: true, close: true },
  ],
}
const railing: Railing = { id: 'r', levelId: 'ground', nodes: [{ x: 5, z: 5 }, { x: 7, z: 5 }], kind: 'bars', height: 1, finish: DEFAULT_FINISH.steel() }
const hole: Void = { id: 'v', levelId: 'ground', nodes: [{ x: -5, z: 5 }, { x: -3, z: 5 }, { x: -3, z: 7 }], railing: true, railingFinish: DEFAULT_FINISH.steel() }

function house(stair: Stair = bent): HouseDoc {
  const doc = emptyDoc()
  doc.stairs = { s: stair }
  doc.railings = { r: styledRailing(railing, 'glass') }
  doc.voids = { v: { ...styledVoid(hole, 'classic'), railingPicked: { wood: true } } }
  return doc
}
/** The house as an object, its stair's fields changed to whatever a file may hold. */
function rawWith(patch: Raw, version = 35): Raw {
  const raw = JSON.parse(docText(house(plain))) as Raw & { stairs: { s: Raw } }
  Object.assign(raw.stairs.s, patch)
  raw.version = version
  return raw
}

describe('save v35', () => {
  it('a new house is v35, and what it holds reads back as written', () => {
    expect(emptyDoc().version).toBe(35)
    expect(read(JSON.parse(docText(house())))).toEqual(house())
    const straight = house({ ...plain, bends: [] })
    expect(read(JSON.parse(docText(straight))).stairs.s).toEqual({ ...plain, bends: [] })
  })

  it('an older file reads none of it', () => {
    const raw = JSON.parse(docText(house({ ...bent, handrail: 'both' }))) as Raw
    raw.version = 34
    const doc = read(raw)
    expect(doc.stairs.s).toEqual({ ...plain, handrail: 'both' })
    expect(doc.railings.r).toEqual({ ...railing, kind: 'glass', finish: { kind: 'painted', color: '#f3efe7' } })
    expect(doc.voids.v).toEqual({ ...hole, railingFinish: { kind: 'painted', color: '#f3efe7' } })
    expect(parseDoc(JSON.stringify(rawWith({ handrail: 'auto' }, 34)))).toBeInstanceOf(Error)
  })

  it.each([
    ['no array', { steps: 4 }],
    ['one step', [{ steps: 1, turn: 'left' }]],
    ['half a step', [{ steps: 4, turn: 'left' }, { steps: 2.5, turn: 'left' }]],
    ['no steps', [{ turn: 'left' }]],
    ['an unknown turn', [{ steps: 4, turn: 'up' }]],
    ['something else in the list', [null]],
  ])('bends that are none (%s) are dropped, and the stair is what its kind says', (_, bends) => {
    expect(read(rawWith({ bends, kind: 'l', turn: 'right' })).stairs.s).toEqual({ ...plain, kind: 'l', turn: 'right' })
  })

  it('an unknown style and a bad picked are dropped; a landing keeps only what it may hold', () => {
    expect(read(rawWith({ style: 'baroque', picked: 'wood' })).stairs.s).toEqual(plain)
    expect(read(rawWith({ picked: { wood: 1, frame: true, roof: true } })).stairs.s).toEqual({ ...plain, picked: { frame: true } })
    expect(read(rawWith({ picked: { wood: false } })).stairs.s).toEqual(plain)
    const bends = [{ steps: 4, turn: 'left', close: true, colour: 1 }, { steps: 1e300, turn: 'right', half: 'yes' }]
    expect(read(rawWith({ bends })).stairs.s.bends).toEqual([{ steps: 4, turn: 'left' }, { steps: 99, turn: 'right' }])
  })
})

describe('a stair with landings carried about (rule 10)', () => {
  const everything = [{ kind: 'stair' as const, id: 's' }, { kind: 'railing' as const, id: 'r' }, { kind: 'void' as const, id: 'v' }]
  const placed = (doc: HouseDoc, placement: Placement) => {
    const result = insertClip(doc, extractGroup(doc, [{ kind: 'stair', id: 's' }]).clip, placement, { replace: true })
    if ('error' in result) throw new Error(result.error)
    return result.doc
  }

  it('mirrored it turns the other way at every landing, over the mirrored ground; twice, it is itself', () => {
    for (const mirror of ['x', 'z'] as const) {
      for (const dir of [0, 1, 2, 3] as const) {
        const doc = house({ ...bent, dir })
        const once = placed(doc, { centre: { x: 0, z: 0 }, mirror })
        expect(once.stairs.s.bends!.map(({ turn }) => turn)).toEqual(['left', 'right', 'left'])
        expect(once.stairs.s).not.toHaveProperty('turn')
        const spots = (stair: Stair, flip: boolean) =>
          stairFootprint({ ...stair, going: undefined }, 3)
            .map(({ x, z }) => ({ x: flip && mirror === 'x' ? -x : x, z: flip && mirror === 'z' ? -z : z }))
            .map(({ x, z }) => `${(x + 0).toFixed(6)},${(z + 0).toFixed(6)}`.replaceAll('-0.000000', '0.000000'))
            .sort()
        expect(spots(once.stairs.s, false)).toEqual(spots(doc.stairs.s, true))
        const twice = placed(once, { centre: { x: 0, z: 0 }, mirror }).stairs.s
        expect(JSON.stringify({ ...twice, at: null })).toBe(JSON.stringify({ ...doc.stairs.s, at: null }))
      }
    }
  })

  it("a mirrored spiral turns the other way, and so do the landings it keeps", () => {
    const doc = house(withBends({ ...plain, kind: 'spiral', turn: 'left' }, bent.bends!))
    const { turn, bends } = placed(doc, { centre: { x: 0, z: 0 }, mirror: 'x' }).stairs.s
    expect([turn, ...bends!.map((bend) => bend.turn)]).toEqual(['right', 'left', 'right', 'left'])
  })

  it('a copy, a saved part and a repeat carry the new fields', () => {
    const doc = house()
    const text = copyText(doc, everything)!.text
    const parsed = parseClip(text)
    if (!parsed || !('clip' in parsed)) throw new Error('no clip')
    expect([parsed.clip.stairs, parsed.clip.railings, parsed.clip.voids]).toEqual([Object.values(doc.stairs), Object.values(doc.railings), Object.values(doc.voids)])
    expect(savePart('stair', text).text).toBe(text)
    const row = { ...doc, repeats: { q: { id: 'q', members: [{ kind: 'stair' as const, id: 's' }], along: { x: 0, y: 0, z: 6 }, count: 2 } } }
    const copies = Object.values(expandRepeats(row).stairs)
    expect(copies).toHaveLength(2)
    for (const copy of copies) expect({ ...copy, id: 's', at: bent.at }).toEqual(bent)
  })

  it('its head can be kept after a mirror as before', () => {
    const once = placed(house(), { centre: { x: 1, z: 2 }, mirror: 'x' }).stairs.s
    expect(keepHead(once, once, 3)).toEqual(once)
  })
})

beforeEach(() => useParts.setState({ parts: [] }))
