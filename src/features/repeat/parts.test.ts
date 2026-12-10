// Saved parts (SPEC v12 rule 5): kept in this browser's localStorage, shared by every house.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { docWith } from '../walls/testDocs'

/** A stand-in for the browser's storage, kept across module reloads as a browser keeps it across page loads. */
class FakeStorage {
  private items = new Map<string, string>()
  get length() {
    return this.items.size
  }
  getItem = (key: string) => this.items.get(key) ?? null
  setItem = (key: string, value: string) => void this.items.set(key, String(value))
  removeItem = (key: string) => void this.items.delete(key)
  clear = () => this.items.clear()
  key = (i: number) => [...this.items.keys()][i] ?? null
}

let storage: FakeStorage
/** The parts module (and the stores it reads) as a fresh page would load them. */
async function load() {
  vi.resetModules()
  const parts = await import('./parts')
  const { useHouse } = await import('../../core/store')
  const { useUI } = await import('../../core/ui')
  const { usePlacing } = await import('../../core/groupActions')
  return { ...parts, useHouse, useUI, usePlacing }
}

beforeEach(() => {
  storage = new FakeStorage()
  vi.stubGlobal('localStorage', storage)
})
afterEach(() => vi.unstubAllGlobals())

describe('saved parts', () => {
  it('saves, lists and deletes parts, under house-builder:parts', async () => {
    const { savePart, deletePart, useParts, PARTS_KEY } = await load()
    expect(useParts.getState().parts).toEqual([])
    const porch = savePart('Porch', '{"houseBuilderClip":1}')
    const shed = savePart('Shed', '{"houseBuilderClip":1,"x":2}')
    expect(useParts.getState().parts.map((p) => p.name)).toEqual(['Porch', 'Shed'])
    expect(JSON.parse(storage.getItem(PARTS_KEY)!)).toEqual([porch, shed])
    expect(typeof porch.savedAt).toBe('number')
    deletePart(porch.id)
    expect(useParts.getState().parts).toEqual([shed])
    expect(JSON.parse(storage.getItem(PARTS_KEY)!)).toEqual([shed])
  })

  it('survives a reload of the page, and ignores what is no list of parts', async () => {
    const first = await load()
    first.savePart('Porch', 'text')
    const again = await load()
    expect(again.useParts.getState().parts.map((p) => p.name)).toEqual(['Porch'])
    storage.setItem(again.PARTS_KEY, '{"not":"a list"')
    expect((await load()).useParts.getState().parts).toEqual([])
  })

  it('names a new part "Part N", the lowest number not taken', async () => {
    const { nextPartName } = await load()
    expect(nextPartName([])).toBe('Part 1')
    expect(nextPartName([{ name: 'Part 1' }, { name: 'Part 3' }])).toBe('Part 2')
  })

  it('saves the selection as its clipboard text, and places it again as a paste does', async () => {
    const { saveSelectionAsPart, placePart, useParts, useHouse, useUI, usePlacing } = await load()
    useHouse.getState().load(docWith({ a: [0, 0, 4, 0] }))
    useUI.setState({ tool: 'select', toasts: [] })
    useUI.getState().setSelected([{ kind: 'wall', id: 'a' }])
    expect(saveSelectionAsPart('Wall bit')).toBe(true)
    const [part] = useParts.getState().parts
    expect(JSON.parse(part.text)).toMatchObject({ houseBuilderClip: 1, clip: { walls: [{ id: 'a' }] } })
    placePart(part.id)
    expect(usePlacing.getState().placing).toMatchObject({ verb: 'Place part' })
    // Nothing selected: nothing to save.
    useUI.getState().setSelected([])
    expect(saveSelectionAsPart('Empty')).toBe(false)
    expect(useParts.getState().parts).toHaveLength(1)
  })
})
