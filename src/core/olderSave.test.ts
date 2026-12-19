// v42 phase 5 (SPEC v42 O2): an older save opens with its points moved onto wall lines, as one undo step with a
// message, and nothing is written until an edit (an import excepted, which is stored as it opens). Each tab is a fresh
// copy of the app's modules over one localStorage fake, as in projects.test.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEY } from './constants'
import { emptyDoc } from './doc'
import { DEFAULT_FINISH } from './finishes'
import { FIRST_PROJECT_ID, OPEN_PROJECT_KEY, PROJECTS_KEY, projectKey, readIndex, type ProjectRow } from './projects'
import { docText } from './save'
import type { FloorShape } from './types'
import { at, wall } from '../features/walls/testDocs'

function fakeLocal(initial: Record<string, string> = {}) {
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
    removeItem: vi.fn((key: string) => void items.delete(key)),
    keys: () => [...items.keys()],
  }
}
type Local = ReturnType<typeof fakeLocal>

function fakeSession(id?: string) {
  const items = new Map<string, string>(id ? [[OPEN_PROJECT_KEY, id]] : [])
  return { items, getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value) }
}

const OFF = at(0.05, -1)
const ON = at(0, -1)

/** A 15 cm wall on x = 0 and a floor whose edge along it lies 5 cm off its line, as a file saved at `version`. */
function houseText(version: number): string {
  const doc = emptyDoc()
  doc.walls.w = wall('w', [0, -5, 0, 5])
  doc.floors.f = { id: 'f', levelId: 'ground', nodes: [OFF, at(3, -1), at(3, 1), at(0.05, 1)], finish: DEFAULT_FINISH.floor(), height: 0, sideFinish: DEFAULT_FINISH.wall() } as FloorShape
  const raw = JSON.parse(docText(doc)) as { version: number }
  raw.version = version
  return JSON.stringify(raw)
}

const row = (id: string, name: string, changed = 0): ProjectRow => ({ id, name, key: projectKey(id), changed })
const houseWrites = (local: Local) => local.writes.splice(0).map(([key]) => key).filter((key) => key !== PROJECTS_KEY)

async function openTab(local: Local, session = fakeSession()) {
  vi.resetModules()
  const save = await import('./save')
  const { useHouse } = await import('./store')
  const { useUI } = await import('./ui')
  const stop = save.initPersistence(local, session)
  const first = () => useHouse.getState().doc.floors.f.nodes[0]
  const steps = () => useHouse.getState().past.map((entry) => entry.label)
  const messages = () => useUI.getState().toasts.map((t) => t.message)
  const undoButton = () => useUI.getState().toasts.find((t) => t.action)?.action
  const edit = () => useHouse.getState().commit('Edit', (draft) => void (draft.levels[0].height = 3.1))
  return { save, useHouse, stop, first, steps, messages, undoButton, edit }
}
let tabs: Awaited<ReturnType<typeof openTab>>[] = []
const tab = async (local: Local, session = fakeSession()) => {
  const one = await openTab(local, session)
  tabs.push(one)
  return one
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  tabs.forEach((one) => one.stop())
  tabs = []
  vi.useRealTimers()
})

describe("the tab's project at start (O2)", () => {
  it('moves the points as one step with a message and Undo, and writes nothing', async () => {
    const text = houseText(25)
    const local = fakeLocal({ [STORAGE_KEY]: text })
    const one = await tab(local)
    expect(one.first()).toEqual(ON)
    expect(one.steps()).toEqual(['Points onto wall lines'])
    expect(one.messages()).toEqual(['2 points moved onto wall lines'])
    expect(one.undoButton()?.label).toBe('Undo')
    vi.advanceTimersByTime(5000)
    expect(local.writes).toEqual([])
    expect(local.items.get(STORAGE_KEY)).toBe(text)
    one.undoButton()!.run()
    expect(one.first()).toEqual(OFF)
    expect(one.steps()).toEqual([])
  })

  it('a reload before any edit opens the old points and moves them again', async () => {
    const local = fakeLocal({ [STORAGE_KEY]: houseText(25) })
    await tab(local)
    vi.advanceTimersByTime(5000)
    const again = await tab(local)
    expect(again.first()).toEqual(ON)
    expect(again.steps()).toEqual(['Points onto wall lines'])
    vi.advanceTimersByTime(5000)
    expect(houseWrites(local)).toEqual([])
  })

  it('the next edit stores the moved points, at v26; opened again, nothing more moves', async () => {
    const local = fakeLocal({ [STORAGE_KEY]: houseText(25) })
    const one = await tab(local)
    one.edit()
    vi.advanceTimersByTime(300)
    expect(houseWrites(local)).toEqual([STORAGE_KEY])
    const stored = JSON.parse(local.items.get(STORAGE_KEY)!) as { version: number; floors: Record<string, FloorShape> }
    expect(stored.version).toBe(26)
    expect(stored.floors.f.nodes[0]).toEqual(ON)
    const again = await tab(local)
    expect(again.first()).toEqual(ON)
    expect(again.steps()).toEqual([])
    expect(again.messages()).toEqual([])
  })

  it("the message's Undo does nothing once another step follows the move", async () => {
    const one = await tab(fakeLocal({ [STORAGE_KEY]: houseText(25) }))
    one.edit()
    one.undoButton()!.run()
    expect(one.steps()).toEqual(['Points onto wall lines', 'Edit'])
    expect(one.first()).toEqual(ON)
  })

  it('a file from v26 on moves nothing and makes no step', async () => {
    const one = await tab(fakeLocal({ [STORAGE_KEY]: houseText(26) }))
    expect(one.first()).toEqual(OFF)
    expect(one.steps()).toEqual([])
    expect(one.messages()).toEqual([])
  })

  it('an older file with nothing in reach makes no step and no message', async () => {
    const raw = JSON.parse(houseText(25)) as { floors: Record<string, FloorShape> }
    raw.floors.f.nodes[0] = at(1, -1)
    raw.floors.f.nodes[3] = at(1, 1)
    const one = await tab(fakeLocal({ [STORAGE_KEY]: JSON.stringify(raw) }))
    expect(one.steps()).toEqual([])
    expect(one.messages()).toEqual([])
  })
})

describe('a project opened from Projects (O2)', () => {
  it('moves the points as one step and writes nothing', async () => {
    const older = houseText(25)
    const local = fakeLocal({
      [PROJECTS_KEY]: JSON.stringify({ version: 1, projects: [row(FIRST_PROJECT_ID, 'My house', 2), row('p2', 'Older', 1)] }),
      [STORAGE_KEY]: houseText(26),
      [projectKey('p2')]: older,
    })
    const one = await tab(local)
    expect(one.steps()).toEqual([])
    expect(one.save.openProject('p2')).toBe(true)
    expect(one.first()).toEqual(ON)
    expect(one.steps()).toEqual(['Points onto wall lines'])
    expect(one.messages()).toEqual(['2 points moved onto wall lines'])
    vi.advanceTimersByTime(5000)
    expect(houseWrites(local)).toEqual([])
    expect(local.items.get(projectKey('p2'))).toBe(older)
  })
})

describe('a message left from another project (review)', () => {
  it("its Undo does not undo the next project's move", async () => {
    const local = fakeLocal({
      [PROJECTS_KEY]: JSON.stringify({ version: 1, projects: [row(FIRST_PROJECT_ID, 'My house', 2), row('p2', 'Older', 1)] }),
      [STORAGE_KEY]: houseText(25),
      [projectKey('p2')]: houseText(25),
    })
    const one = await tab(local)
    const first = one.undoButton()!
    expect(one.save.openProject('p2')).toBe(true)
    first.run()
    expect(one.first()).toEqual(ON)
    expect(one.steps()).toEqual(['Points onto wall lines'])
  })
})

describe('an imported file (O2)', () => {
  it('is stored as it opens, with its points moved at once; reopened, nothing more moves', async () => {
    const local = fakeLocal({ [STORAGE_KEY]: houseText(26) })
    const one = await tab(local)
    await one.save.importFile(new File([houseText(25)], 'older.json'))
    expect(one.messages()).toEqual(['House imported', '2 points moved onto wall lines'])
    expect(one.steps()).toEqual(['Points onto wall lines'])
    const added = readIndex(local).projects[1]
    // The move is stored before any autosave delay, and nothing more is written after it.
    expect(houseWrites(local)).toEqual([added.key, added.key])
    vi.advanceTimersByTime(5000)
    expect(houseWrites(local)).toEqual([])
    const stored = JSON.parse(local.items.get(added.key)!) as { version: number; floors: Record<string, FloorShape> }
    expect([stored.version, stored.floors.f.nodes[0]]).toEqual([26, ON])
    const again = await tab(local, fakeSession(added.id))
    expect(again.first()).toEqual(ON)
    expect(again.steps()).toEqual([])
  })

  it("Undo then stores the old points, as any undo is", async () => {
    const local = fakeLocal({ [STORAGE_KEY]: houseText(26) })
    const one = await tab(local)
    await one.save.importFile(new File([houseText(25)], 'older.json'))
    one.undoButton()!.run()
    vi.advanceTimersByTime(300)
    const added = readIndex(local).projects[1]
    const stored = JSON.parse(local.items.get(added.key)!) as { floors: Record<string, FloorShape> }
    expect(stored.floors.f.nodes[0]).toEqual(OFF)
  })
})
