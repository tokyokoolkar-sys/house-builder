// Hotfix: a parapet on a flat roof stands on the roof's top, so its base is above any platform. It must load, keep
// that base on every move, and a saved house that still cannot be read is kept aside before an autosave overwrites it.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { referenceHouses } from '../dev/referenceHouses'
import { moveWhole } from '../features/railings/railingDrag'
import { expandRepeats } from '../features/repeat/expand'
import { copyText, parseClip } from './clipboard'
import { PLATFORM_HEIGHT_MAX, RAILING_BASE_MAX, STORAGE_KEY, UNREADABLE_STORAGE_KEY } from './constants'
import { emptyDoc } from './doc'
import { extractGroup, insertClip } from './group'
import { initPersistence, parseDoc } from './save'
import { useHouse } from './store'
import type { HouseDoc, Railing } from './types'
import { useUI } from './ui'

/** The house an insert gives, or a failed test with the reason it was refused. */
function placed(result: ReturnType<typeof insertClip>): { doc: HouseDoc } {
  if ('error' in result) throw new Error(result.error)
  return result
}

/** The v15 reference house and its parapets: the railings the roof card's button put on its flat roof. */
function parapetHouse(): { doc: HouseDoc; parapets: Railing[] } {
  const doc = referenceHouses().v15
  const parapets = Object.values(doc.railings).filter((r) => (r.base ?? 0) > PLATFORM_HEIGHT_MAX)
  return { doc, parapets }
}

describe('every reference house loads as it was saved', () => {
  it.each(Object.entries(referenceHouses()))('%s', (_, doc) => {
    const read = parseDoc(JSON.stringify(doc))
    expect(read).not.toBeInstanceOf(Error)
    expect(read).toEqual(doc)
  })
})

describe("a railing's base on load", () => {
  const withBase = (base: number) => {
    const { doc, parapets } = parapetHouse()
    doc.railings[parapets[0].id] = { ...parapets[0], base }
    return JSON.stringify(doc)
  }
  const height = () => {
    const { doc, parapets } = parapetHouse()
    return doc.levels.find((l) => l.id === parapets[0].levelId)!.height
  }

  it('the v15 house has parapets above any platform', () => {
    expect(parapetHouse().parapets.length).toBeGreaterThan(0)
  })

  it('loads up to the highest roof top of its level', () => {
    expect(parseDoc(withBase(RAILING_BASE_MAX(height())))).not.toBeInstanceOf(Error)
  })

  it('is pulled in to that bound above it (v19), as a height is', () => {
    const read = parseDoc(withBase(RAILING_BASE_MAX(height()) + 0.01))
    if (read instanceof Error) throw read
    expect(read.railings[parapetHouse().parapets[0].id].base).toBe(RAILING_BASE_MAX(height()))
  })

  it('is refused below 0', () => {
    expect(parseDoc(withBase(-0.01))).toBeInstanceOf(Error)
  })

  it('a column keeps its platform bound', () => {
    const doc = emptyDoc()
    doc.columns.c = { id: 'c', levelId: 'ground', at: { x: 0, z: 0 }, section: 'square', width: 0.2, height: 1, base: 2, finish: { kind: 'metal', color: 'charcoal' } }
    expect(parseDoc(JSON.stringify(doc))).toBeInstanceOf(Error)
  })
})

describe('a parapet keeps its roof-top base when moved', () => {
  it('dragged whole', () => {
    const [parapet] = parapetHouse().parapets
    expect(moveWhole(parapet, 0.5, -0.25).base).toBe(parapet.base)
  })

  it('moved as a group (Move, by an offset)', () => {
    const { doc, parapets } = parapetHouse()
    const { clip } = extractGroup(doc, parapets.map((r) => ({ kind: 'railing' as const, id: r.id })))
    const res = placed(insertClip(doc, clip, { centre: { x: 0, z: 0 }, offset: { x: 0.3, z: 0.2 } }, { replace: true }))
    for (const r of parapets) expect(res.doc.railings[r.id].base).toBe(r.base)
  })

  it('turned and mirrored as a group', () => {
    const { doc, parapets } = parapetHouse()
    const { clip } = extractGroup(doc, parapets.map((r) => ({ kind: 'railing' as const, id: r.id })))
    const res = placed(insertClip(doc, clip, { centre: { x: 1, z: 1 }, angle: Math.PI / 2, mirror: 'x' }, { replace: true }))
    for (const r of parapets) expect(res.doc.railings[r.id].base).toBe(r.base)
  })

  it('copied and pasted', () => {
    const { doc, parapets } = parapetHouse()
    const copied = copyText(doc, parapets.map((r) => ({ kind: 'railing' as const, id: r.id })))!
    const parsed = parseClip(copied.text)
    if (!parsed || !('clip' in parsed) || !parsed.clip) throw new Error('clip not read')
    expect((parsed.clip.railings ?? []).map((r) => r.base)).toEqual(parapets.map((r) => r.base))
    const res = placed(insertClip(doc, parsed.clip, { centre: { x: 0, z: 0 }, offset: { x: 0.5, z: 0 } }, { freshIds: true }))
    const pasted = Object.values(res.doc.railings).filter((r) => !doc.railings[r.id])
    expect(pasted.map((r) => r.base).sort()).toEqual(parapets.map((r) => r.base).sort())
  })

  it("repeated along the plan, its copies stand on the roof's top too", () => {
    const { doc, parapets } = parapetHouse()
    const [parapet] = parapets
    doc.repeats.rp = { id: 'rp', members: [{ kind: 'railing', id: parapet.id }], along: { x: 0, y: 0, z: 0.5 }, count: 2 }
    const copies = Object.values(expandRepeats(doc).railings).filter((r) => r.id !== parapet.id && !doc.railings[r.id])
    expect(copies.length).toBe(1)
    expect(copies[0].base).toBe(parapet.base)
  })
})

function fakeStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial))
  const writes: [string, string][] = []
  return {
    items,
    writes,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => {
      writes.push([key, value])
      items.set(key, value)
    }),
  }
}
const messages = () => useUI.getState().toasts.map((t) => t.message)

describe('a saved house that cannot be read is kept', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useHouse.getState().load(emptyDoc())
    useUI.setState({ toasts: [] })
  })
  afterEach(() => void vi.useRealTimers())

  it('is copied aside before anything is written, and the toast says so', () => {
    const storage = fakeStorage({ [STORAGE_KEY]: '{oops' })
    const stop = initPersistence(storage)
    expect(storage.writes).toEqual([[UNREADABLE_STORAGE_KEY, '{oops']])
    expect(messages()).toEqual(['Saved house could not be read: a copy was kept'])
    // The next edit's autosave writes the main key only; the copy stays.
    useHouse.getState().commit('Edit', (draft) => void (draft.levels[0].height = 3))
    vi.advanceTimersByTime(300)
    expect(storage.items.get(UNREADABLE_STORAGE_KEY)).toBe('{oops')
    stop()
  })

  it('never replaces a copy already kept, and keeps a different one beside it', () => {
    const storage = fakeStorage({ [STORAGE_KEY]: '{second', [UNREADABLE_STORAGE_KEY]: '{first' })
    const stop = initPersistence(storage)
    expect(storage.items.get(UNREADABLE_STORAGE_KEY)).toBe('{first')
    // v22a fix: '{second' would otherwise have no copy once the first save writes over it.
    expect(storage.writes).toHaveLength(1)
    expect(storage.writes[0][0]).toMatch(new RegExp(`^${UNREADABLE_STORAGE_KEY}:\\d+$`))
    expect(storage.writes[0][1]).toBe('{second')
    expect(storage.items.get(STORAGE_KEY)).toBe('{second')
    stop()
  })

  it('a house with parapets, saved before this fix, now loads and is not copied', () => {
    const { doc } = parapetHouse()
    const storage = fakeStorage({ [STORAGE_KEY]: JSON.stringify(doc) })
    const stop = initPersistence(storage)
    expect(useHouse.getState().doc).toEqual(doc)
    expect(storage.items.has(UNREADABLE_STORAGE_KEY)).toBe(false)
    expect(messages()).toEqual([])
    stop()
  })
})
