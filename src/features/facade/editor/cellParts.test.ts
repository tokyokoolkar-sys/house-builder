// v36 (SPEC v36 rule 13): saved cells, kept in the browser's storage under house-builder:cells.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultPattern } from '../../../core/facadePattern'
import { useHouse } from '../../../core/store'
import { useUI } from '../../../core/ui'
import { MATERIAL_NATURAL, patternAt } from './cellEdit'
import { CELLS_KEY, CELLS_NOT_KEPT, deleteCell, nextCellName, placeCell, readCells, saveCell, useSavedCells } from './cellParts'
import { patternDoc, WALL } from './testCells'

/** A storage in memory; `full` makes every write throw as a full one does. */
function memoryStorage(full = false) {
  const items = new Map<string, string>()
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (full) throw new DOMException('full', 'QuotaExceededError')
      items.set(key, value)
    },
    removeItem: (key: string) => void items.delete(key),
    clear: () => items.clear(),
    key: () => null,
    length: 0,
  }
}

const fin = () => {
  const cell = structuredClone(defaultPattern().cell)
  cell.w = 0.3
  cell.parts.push({ kind: 'prism', x: 0, y: 0, z: 0.02, sx: 0.1, sy: 0.2, sz: 0.04, pitch: 0, yaw: 10, roll: 0, material: { kind: 'aluminium', color: '#b9bec4' }, outline: [{ x: 0, z: 0 }, { x: 0.1, z: 0 }, { x: 0, z: 0.2 }] })
  cell.parts.push({ kind: 'panel', x: 0, y: 0, z: 0.01, sx: 0.2, sy: 0.2, sz: 0.005, pitch: 0, yaw: 0, roll: 0, material: { kind: 'corten', color: '#8a4a2a' }, holes: { shape: 'square', pitch: 0.02, open: 0.4 } })
  return cell
}

beforeEach(() => {
  useSavedCells.setState({ cells: [] })
  useUI.setState({ toasts: [] })
  useHouse.getState().load(patternDoc())
})
afterEach(() => vi.unstubAllGlobals())

describe('saved cells', () => {
  it('round-trips every field through the storage', () => {
    const storage = memoryStorage()
    vi.stubGlobal('localStorage', storage)
    expect(saveCell('Fin', fin())).toBe(true)
    expect(saveCell('  ', fin())).toBe(true)
    const read = readCells(storage)
    expect(read.map((one) => one.name)).toEqual(['Fin', 'Cell 1'])
    expect(read[0].cell).toEqual(fin())
    expect(typeof read[0].saved).toBe('number')
    expect(JSON.parse(storage.items.get(CELLS_KEY)!)).toHaveLength(2)
    expect(nextCellName()).toBe('Cell 2')
    deleteCell(0)
    expect(readCells(storage).map((one) => one.name)).toEqual(['Cell 1'])
  })

  it('drops what is not a cell, and holds a stored cell in its limits', () => {
    const storage = memoryStorage()
    const bad = [
      { name: 'ok', saved: 1, cell: { w: 9, h: 0.1, d: 0.1, parts: [{ kind: 'box' }, { ...fin().parts[0], kind: 'spike' }, fin().parts[0]] } },
      { name: 'no cell', saved: 2 },
      'text',
    ]
    storage.items.set(CELLS_KEY, JSON.stringify(bad))
    const read = readCells(storage)
    expect(read).toHaveLength(1)
    expect(read[0].cell.w).toBe(3)
    expect(read[0].cell.parts).toEqual([fin().parts[0]])
    storage.items.set(CELLS_KEY, '{nope')
    expect(readCells(storage)).toEqual([])
  })

  it("drops a stored prism whose outline crosses itself, and gives a colour that is none its material's own", () => {
    const storage = memoryStorage()
    const bow = { ...fin().parts[1], outline: [{ x: -0.05, z: -0.05 }, { x: 0.05, z: 0.05 }, { x: 0.05, z: -0.05 }, { x: -0.05, z: 0.05 }] }
    const odd = { ...fin().parts[0], material: { kind: 'timber', color: 'not-a-colour' } }
    const cell = { ...fin(), parts: [bow, odd, fin().parts[1]] }
    storage.items.set(CELLS_KEY, JSON.stringify([{ name: 'odd', saved: 1, cell }]))
    const read = readCells(storage)[0].cell
    expect(read.parts.map((p) => p.kind)).toEqual(['box', 'prism'])
    expect(read.parts[0].material).toEqual({ kind: 'timber', color: MATERIAL_NATURAL.timber })
    expect(read.parts[1]).toEqual(fin().parts[1])
  })

  it('says so when the storage is full, and loses nothing: the list stays for this page, the cell in the house', () => {
    const storage = memoryStorage(true)
    vi.stubGlobal('localStorage', storage)
    expect(saveCell('Fin', fin())).toBe(false)
    expect(useUI.getState().toasts.map((t) => t.message)).toEqual([CELLS_NOT_KEPT])
    expect(useSavedCells.getState().cells.map((one) => one.name)).toEqual(['Fin'])
    expect(patternAt(useHouse.getState().doc, WALL)!.cell).toEqual(defaultPattern().cell)
  })

  it('places one as the cell, one undo step', () => {
    vi.stubGlobal('localStorage', memoryStorage())
    saveCell('Fin', fin())
    expect(placeCell(WALL, 0)).toBe(true)
    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Place cell: Fin'])
    expect(patternAt(useHouse.getState().doc, WALL)!.cell).toEqual(fin())
    expect(placeCell(WALL, 4)).toBe(false)
    useHouse.getState().undo()
    expect(patternAt(useHouse.getState().doc, WALL)!.cell).toEqual(defaultPattern().cell)
  })
})
