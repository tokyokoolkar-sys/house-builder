// Several projects (SPEC v22 22a, P1-P6), over fake storages. Two tabs are two module instances over one
// localStorage fake, each with its own sessionStorage fake.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEY, UNREADABLE_STORAGE_KEY } from './constants'
import { emptyDoc } from './doc'
import { DEFAULT_FINISH } from './finishes'
import {
  createProject,
  deleteProject,
  duplicateProject,
  FIRST_PROJECT_ID,
  OPEN_PROJECT_KEY,
  PROJECTS_KEY,
  projectKey,
  readIndex,
  renameProject,
  startingProject,
  touch,
  unreadableKey,
  NewerIndexError,
  type ProjectRow,
} from './projects'
import type { HouseDoc } from './types'

type Local = ReturnType<typeof fakeLocal>

function fakeLocal(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial))
  const state = { full: false }
  const writes: [string, string][] = []
  return {
    items,
    writes,
    state,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => {
      // P6: a full storage throws, as the browser's does.
      if (state.full) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
      writes.push([key, value])
      items.set(key, value)
    }),
    removeItem: vi.fn((key: string) => void items.delete(key)),
    keys: () => [...items.keys()],
  }
}

function fakeSession(id?: string) {
  const items = new Map<string, string>(id ? [[OPEN_PROJECT_KEY, id]] : [])
  return { items, getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value) }
}

/** A house saved by v14+ (pretty-printed, so a rewrite would show), with one floor. */
function houseText(name: string): string {
  const doc: HouseDoc = emptyDoc()
  doc.floors[name] = {
    id: name,
    levelId: 'ground',
    nodes: [
      { x: 0, z: 0 },
      { x: 2, z: 0 },
      { x: 2, z: 2 },
    ],
    finish: DEFAULT_FINISH.floor(),
    height: 0,
    sideFinish: DEFAULT_FINISH.wall(),
  }
  return JSON.stringify(doc, null, 2)
}

const indexText = (projects: ProjectRow[]) => JSON.stringify({ version: 1, projects })
const row = (id: string, name: string, changed = 0): ProjectRow => ({ id, name, key: projectKey(id), changed })

/** A fresh copy of the app's modules: one browser tab. */
async function openTab(local: Local, session = fakeSession()) {
  vi.resetModules()
  const save = await import('./save')
  const { useHouse } = await import('./store')
  const { useUI } = await import('./ui')
  const stop = save.initPersistence(local, session)
  const edit = (height: number) => useHouse.getState().commit('Edit', (draft) => void (draft.levels[0].height = height))
  const messages = () => useUI.getState().toasts.map((t) => t.message)
  return { save, useHouse, useUI, stop, edit, messages, session }
}
type Tab = Awaited<ReturnType<typeof openTab>>

let tabs: Tab[] = []
const tab = async (local: Local, session = fakeSession()) => {
  const one = await openTab(local, session)
  tabs.push(one)
  return one
}
/** The house keys written since the last call. */
const houseWrites = (local: Local) => local.writes.splice(0).map(([key]) => key).filter((key) => key !== PROJECTS_KEY)

beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  tabs.forEach((one) => one.stop())
  tabs = []
  vi.useRealTimers()
})

describe('project 1 is the house already in this browser (P1, P2)', () => {
  it('gives one project "My house" at house-builder:doc, and leaves its text byte-identical', async () => {
    const text = houseText('f1')
    const local = fakeLocal({ [STORAGE_KEY]: text })
    const { useHouse, save } = await tab(local)
    expect(readIndex(local).projects).toEqual([row(FIRST_PROJECT_ID, 'My house')])
    expect(readIndex(local).projects[0].key).toBe('house-builder:doc')
    expect(Object.keys(useHouse.getState().doc.floors)).toEqual(['f1'])
    expect(save.openProjectId()).toBe(FIRST_PROJECT_ID)
    // Starting up writes nothing at all.
    expect(local.writes).toEqual([])
    expect(local.items.get(STORAGE_KEY)).toBe(text)
    vi.advanceTimersByTime(5000)
    expect(local.items.get(STORAGE_KEY)).toBe(text)
    expect([...local.items.keys()]).toEqual([STORAGE_KEY])
  })

  it('saves an edit to house-builder:doc only, and lists the index', async () => {
    const local = fakeLocal({ [STORAGE_KEY]: houseText('f1') })
    const { edit } = await tab(local)
    edit(3.2)
    vi.advanceTimersByTime(300)
    expect(houseWrites(local)).toEqual([STORAGE_KEY])
    expect(readIndex(local).projects.map((one) => [one.id, one.name])).toEqual([[FIRST_PROJECT_ID, 'My house']])
    expect(JSON.parse(local.items.get(PROJECTS_KEY)!).projects[0].changed).toBeGreaterThan(0)
  })

  it('on a browser with no keys: one project "My house", its key written by the first autosave', async () => {
    const local = fakeLocal()
    const { edit } = await tab(local)
    expect(readIndex(local).projects).toEqual([row(FIRST_PROJECT_ID, 'My house')])
    expect(local.writes).toEqual([])
    edit(3.2)
    vi.advanceTimersByTime(300)
    expect(houseWrites(local)).toEqual([STORAGE_KEY])
  })

  it('an unreadable house 1 is copied aside and listed, never overwritten at start', async () => {
    const local = fakeLocal({ [STORAGE_KEY]: '{oops' })
    const { messages } = await tab(local)
    expect(readIndex(local).projects.map((one) => one.id)).toEqual([FIRST_PROJECT_ID])
    expect(local.writes).toEqual([[UNREADABLE_STORAGE_KEY, '{oops']])
    expect(local.items.get(STORAGE_KEY)).toBe('{oops')
    expect(messages()).toEqual(['Saved house could not be read: a copy was kept'])
  })
})

describe('a missing or wrong index is rebuilt from the keys (P2)', () => {
  const text = houseText('f1')
  const other = houseText('f2')
  it.each([
    ['garbage', '{nope'],
    ['an array', '[]'],
    // v22a fix: a later version's rows are read (see "an index a newer build made"); a version this build never wrote is not.
    ['the wrong version', JSON.stringify({ version: 0, projects: [row('house', 'Mine')] })],
    ['projects not a list', JSON.stringify({ version: 1, projects: 'all' })],
    ['no rows', indexText([])],
    ['a row pointing at another key', JSON.stringify({ version: 1, projects: [{ id: 'abc', name: 'X', key: STORAGE_KEY, changed: 1 }] })],
  ])('%s', (_name, stored) => {
    const local = fakeLocal({ [STORAGE_KEY]: text, [projectKey('abc')]: other, [PROJECTS_KEY]: stored })
    expect(readIndex(local).projects).toEqual([row(FIRST_PROJECT_ID, 'My house'), row('abc', 'Project 2')])
    expect(local.writes).toEqual([])
  })

  it('adds the rows an index is missing, and keeps the ones it has', () => {
    const local = fakeLocal({ [STORAGE_KEY]: text, [projectKey('abc')]: other, [PROJECTS_KEY]: indexText([row('abc', 'Porch', 5)]) })
    expect(readIndex(local).projects).toEqual([row(FIRST_PROJECT_ID, 'My house'), row('abc', 'Porch', 5)])
  })

  it('ignores keys that are not projects (the unreadable copy, the index itself)', () => {
    const local = fakeLocal({ [UNREADABLE_STORAGE_KEY]: '{x', [unreadableKey('abc')]: '{y', 'house-builder:parts': '[]', [projectKey('abc')]: other })
    expect(readIndex(local).projects).toEqual([row('abc', 'Project 1')])
  })

  it('never writes house-builder:doc while rebuilding, even when the next change stores the index', async () => {
    const local = fakeLocal({ [STORAGE_KEY]: text, [PROJECTS_KEY]: '{nope' })
    const { save } = await tab(local)
    expect(save.newProject()).toBe(true)
    expect(local.items.get(STORAGE_KEY)).toBe(text)
    expect(local.writes.some(([key]) => key === STORAGE_KEY)).toBe(false)
    expect(readIndex(local).projects.map((one) => one.name)).toEqual(['My house', 'Project 2'])
  })
})

describe('each tab saves to its own project (P3)', () => {
  it('two tabs on two projects write only their own keys, also after the other changed the list', async () => {
    const local = fakeLocal({ [STORAGE_KEY]: houseText('f1'), [projectKey('b')]: houseText('f2'), [PROJECTS_KEY]: indexText([row('house', 'My house', 1), row('b', 'Barn', 2)]) })
    const a = await tab(local, fakeSession('house'))
    const b = await tab(local, fakeSession('b'))
    expect(Object.keys(a.useHouse.getState().doc.floors)).toEqual(['f1'])
    expect(Object.keys(b.useHouse.getState().doc.floors)).toEqual(['f2'])
    a.edit(3.1)
    vi.advanceTimersByTime(300)
    expect(houseWrites(local)).toEqual([STORAGE_KEY])
    b.edit(3.2)
    vi.advanceTimersByTime(300)
    expect(houseWrites(local)).toEqual([projectKey('b')])

    // Tab A makes a project (and opens it), renames B's, makes and deletes another.
    expect(a.save.newProject()).toBe(true)
    const c = a.save.openProjectId()!
    expect(houseWrites(local)).toEqual([projectKey(c)])
    expect(a.save.renameOne('b', 'Big barn')).toBe(true)
    const d = createProject(local, 'Doomed', houseText('f4'))
    expect(deleteProject(local, d.id)).toBeNull()
    houseWrites(local)

    b.edit(3.3)
    vi.advanceTimersByTime(300)
    expect(houseWrites(local)).toEqual([projectKey('b')])
    a.edit(3.4)
    vi.advanceTimersByTime(300)
    expect(houseWrites(local)).toEqual([projectKey(c)])
    // B's save did not undo A's rename, nor A's save the list A made.
    expect(readIndex(local).projects.map((one) => one.name)).toEqual(['My house', 'Big barn', 'Project 3'])
    expect(JSON.parse(local.items.get(projectKey('b'))!).levels[0].height).toBe(3.3)
    expect(JSON.parse(local.items.get(projectKey(c))!).levels[0].height).toBe(3.4)
  })

  it('a project another tab deleted while open is listed again by its next save, not lost', async () => {
    const local = fakeLocal({ [STORAGE_KEY]: houseText('f1'), [projectKey('b')]: houseText('f2'), [PROJECTS_KEY]: indexText([row('house', 'My house', 1), row('b', 'Barn', 2)]) })
    const b = await tab(local, fakeSession('b'))
    expect(deleteProject(local, 'b')).toBeNull()
    b.edit(3.2)
    vi.advanceTimersByTime(300)
    expect(houseWrites(local)).toEqual([projectKey('b')])
    expect(readIndex(local).projects.map((one) => one.name)).toEqual(['My house', 'Barn'])
  })

  it('a reload reopens the tab\'s project; a new tab opens the one changed last', async () => {
    const local = fakeLocal({ [STORAGE_KEY]: houseText('f1'), [projectKey('b')]: houseText('f2'), [PROJECTS_KEY]: indexText([row('house', 'My house', 1), row('b', 'Barn', 2)]) })
    const session = fakeSession()
    const first = await tab(local, session)
    expect(first.save.openProjectId()).toBe('b')
    expect(first.save.openProject('house')).toBe(true)
    expect(session.items.get(OPEN_PROJECT_KEY)).toBe('house')
    first.stop()
    const reloaded = await tab(local, session)
    expect(reloaded.save.openProjectId()).toBe('house')
    // A tab whose project was deleted since opens the one changed last.
    const stale = await tab(local, fakeSession('gone'))
    expect(stale.save.openProjectId()).toBe('b')
  })
})

describe('opening another project (P4)', () => {
  const twoProjects = () =>
    fakeLocal({ [STORAGE_KEY]: houseText('f1'), [projectKey('b')]: houseText('f2'), [PROJECTS_KEY]: indexText([row('house', 'My house', 2), row('b', 'Barn', 1)]) })

  it('writes the pending save of the open project first, then loads the other and clears undo', async () => {
    const local = twoProjects()
    const barn = local.items.get(projectKey('b'))
    const one = await tab(local, fakeSession('house'))
    one.edit(3.4)
    vi.advanceTimersByTime(200)
    expect(houseWrites(local)).toEqual([])
    expect(one.save.openProject('b')).toBe(true)
    expect(houseWrites(local)).toEqual([STORAGE_KEY])
    expect(JSON.parse(local.items.get(STORAGE_KEY)!).levels[0].height).toBe(3.4)
    expect(Object.keys(one.useHouse.getState().doc.floors)).toEqual(['f2'])
    expect(one.useHouse.getState().canUndo).toBe(false)
    // Opening is not an edit: nothing is written back, to either key.
    vi.advanceTimersByTime(5000)
    expect(houseWrites(local)).toEqual([])
    expect(local.items.get(projectKey('b'))).toBe(barn)
  })

  it('keeps an unreadable project aside, says so and stays on the open one', async () => {
    const local = twoProjects()
    local.items.set(projectKey('b'), '{oops')
    const one = await tab(local, fakeSession('house'))
    expect(one.save.openProject('b')).toBe(false)
    expect(one.save.openProjectId()).toBe('house')
    expect(Object.keys(one.useHouse.getState().doc.floors)).toEqual(['f1'])
    expect(local.items.get(unreadableKey('b'))).toBe('{oops')
    expect(local.items.get(projectKey('b'))).toBe('{oops')
    expect(one.messages()).toEqual(['"Barn" could not be read: a copy was kept'])
  })

  it('New opens an empty lot; Duplicate copies the stored text after the source', async () => {
    const local = twoProjects()
    const one = await tab(local, fakeSession('house'))
    expect(one.save.duplicateOne('b')).toBe(true)
    const projects = readIndex(local).projects
    expect(projects.map((p) => p.name)).toEqual(['My house', 'Barn', 'Barn copy'])
    expect(local.items.get(projects[2].key)).toBe(local.items.get(projectKey('b')))
    expect(one.save.openProjectId()).toBe('house')
    expect(one.save.newProject()).toBe(true)
    expect(one.useHouse.getState().doc).toEqual(emptyDoc())
    expect(readIndex(local).projects.at(-1)!.name).toBe('Project 4')
  })
})

describe('delete (P4)', () => {
  it('refuses the last project', async () => {
    const text = houseText('f1')
    const local = fakeLocal({ [STORAGE_KEY]: text })
    expect(deleteProject(local, FIRST_PROJECT_ID, 'My house')).toBe('last')
    const one = await tab(local)
    expect(one.save.deleteOne(FIRST_PROJECT_ID, 'My house')).toBe(false)
    expect(local.items.get(STORAGE_KEY)).toBe(text)
    expect(local.removeItem).not.toHaveBeenCalled()
  })

  it('deleting project 2 removes only its key and its row', () => {
    const text = houseText('f1')
    const local = fakeLocal({ [STORAGE_KEY]: text, [projectKey('b')]: houseText('f2'), [projectKey('c')]: houseText('f3') })
    expect(deleteProject(local, 'b')).toBeNull()
    expect(local.removeItem.mock.calls).toEqual([[projectKey('b')]])
    expect([...local.items.keys()].sort()).toEqual([PROJECTS_KEY, STORAGE_KEY, projectKey('c')].sort())
    expect(local.items.get(STORAGE_KEY)).toBe(text)
    expect(readIndex(local).projects.map((one) => one.id)).toEqual([FIRST_PROJECT_ID, 'c'])
  })

  it('removes house-builder:doc only when the confirm named project 1', () => {
    const local = fakeLocal({ [STORAGE_KEY]: houseText('f1'), [projectKey('b')]: houseText('f2') })
    expect(deleteProject(local, FIRST_PROJECT_ID)).toBe('unconfirmed')
    expect(deleteProject(local, FIRST_PROJECT_ID, 'Barn')).toBe('unconfirmed')
    expect(local.items.has(STORAGE_KEY)).toBe(true)
    expect(local.writes).toEqual([])
    expect(deleteProject(local, FIRST_PROJECT_ID, 'My house')).toBeNull()
    expect(local.items.has(STORAGE_KEY)).toBe(false)
    expect(readIndex(local).projects.map((one) => one.id)).toEqual(['b'])
  })

  it('deleting the open project opens another first', async () => {
    const local = fakeLocal({ [STORAGE_KEY]: houseText('f1'), [projectKey('b')]: houseText('f2'), [PROJECTS_KEY]: indexText([row('house', 'My house', 1), row('b', 'Barn', 2)]) })
    const one = await tab(local, fakeSession('b'))
    expect(one.save.deleteOne('b', 'Barn')).toBe(true)
    expect(one.save.openProjectId()).toBe('house')
    expect(local.items.has(projectKey('b'))).toBe(false)
    vi.advanceTimersByTime(5000)
    expect(local.items.has(projectKey('b'))).toBe(false)
  })
})

describe('import opens a new project (P5)', () => {
  it('makes a project named from the file and leaves the open one byte-identical', async () => {
    const text = houseText('f1')
    const local = fakeLocal({ [STORAGE_KEY]: text })
    const one = await tab(local)
    await one.save.importFile(new File([houseText('porch')], 'Porch plan.json'))
    const projects = readIndex(local).projects
    expect(projects.map((p) => p.name)).toEqual(['My house', 'Porch plan'])
    expect(one.save.openProjectId()).toBe(projects[1].id)
    expect(Object.keys(one.useHouse.getState().doc.floors)).toEqual(['porch'])
    expect(one.messages()).toEqual(['House imported'])
    vi.advanceTimersByTime(5000)
    expect(local.items.get(STORAGE_KEY)).toBe(text)
    expect(houseWrites(local)).toEqual([projects[1].key])
  })

  it('a file that does not parse creates nothing', async () => {
    const local = fakeLocal({ [STORAGE_KEY]: houseText('f1') })
    const one = await tab(local)
    await one.save.importFile(new File(['{"version":38}'], 'bad.json'))
    expect(local.writes).toEqual([])
    expect(one.messages()).toEqual(['Import failed: this house was saved by a newer version'])
    await one.save.importFile(new File(['{"name":"a list"}'], 'list.json'))
    expect(one.messages().at(-1)).toBe('Import failed: this file is not a house')
    expect(local.writes).toEqual([])
    expect(one.save.openProjectId()).toBe(FIRST_PROJECT_ID)
  })
})

describe('a full storage (P6)', () => {
  it('a save that throws changes no key and not the index, and says so', async () => {
    const local = fakeLocal({ [STORAGE_KEY]: houseText('f1'), [PROJECTS_KEY]: indexText([row('house', 'My house', 1)]) })
    const before = new Map(local.items)
    const one = await tab(local)
    local.state.full = true
    one.edit(3.5)
    vi.advanceTimersByTime(300)
    expect(local.items).toEqual(before)
    expect(one.messages()).toEqual(['Could not save the house in this browser'])
    // The house stays on screen.
    expect(one.useHouse.getState().doc.levels[0].height).toBe(3.5)
  })

  it('New, Duplicate, Rename and Import change nothing when storage is full', async () => {
    const local = fakeLocal({ [STORAGE_KEY]: houseText('f1'), [PROJECTS_KEY]: indexText([row('house', 'My house', 1)]) })
    const before = new Map(local.items)
    const one = await tab(local)
    local.state.full = true
    expect(one.save.newProject()).toBe(false)
    expect(one.save.duplicateOne('house')).toBe(false)
    expect(one.save.renameOne('house', 'Other')).toBe(false)
    await one.save.importFile(new File([houseText('porch')], 'porch.json'))
    expect(local.items).toEqual(before)
    expect(one.save.openProjectId()).toBe('house')
    expect(Object.keys(one.useHouse.getState().doc.floors)).toEqual(['f1'])
    expect(one.messages()).toEqual(['Could not save the house in this browser'])
  })

  it('a new project whose index write fails takes its house key back out', () => {
    const local = fakeLocal({ [STORAGE_KEY]: houseText('f1') })
    local.setItem.mockImplementation((key: string, value: string) => {
      if (key === PROJECTS_KEY) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
      local.items.set(key, value)
    })
    expect(() => createProject(local, 'New', houseText('f2'))).toThrow()
    expect([...local.items.keys()]).toEqual([STORAGE_KEY])
    expect(() => duplicateProject(local, FIRST_PROJECT_ID, '')).toThrow()
    expect([...local.items.keys()]).toEqual([STORAGE_KEY])
  })
})

describe('?ref= mode (P6): no persistence, nothing written', () => {
  it('without initPersistence the menu does nothing and import only replaces the house on screen', async () => {
    vi.resetModules()
    const save = await import('./save')
    const { useHouse } = await import('./store')
    const local = fakeLocal({ [STORAGE_KEY]: houseText('f1') })
    vi.stubGlobal('localStorage', local)
    vi.stubGlobal('sessionStorage', fakeSession())
    try {
      expect(save.openProjectId()).toBeNull()
      expect(save.newProject()).toBe(false)
      expect(save.openProject(FIRST_PROJECT_ID)).toBe(false)
      expect(save.duplicateOne(FIRST_PROJECT_ID)).toBe(false)
      expect(save.deleteOne(FIRST_PROJECT_ID, 'My house')).toBe(false)
      await save.importFile(new File([houseText('porch')], 'porch.json'))
      useHouse.getState().commit('Edit', (draft) => void (draft.levels[0].height = 3.3))
      vi.advanceTimersByTime(5000)
      expect(Object.keys(useHouse.getState().doc.floors)).toEqual(['porch'])
      expect(local.writes).toEqual([])
      expect(local.removeItem).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('the index functions', () => {
  it('rename keeps the key and refuses an empty name', () => {
    const local = fakeLocal({ [STORAGE_KEY]: houseText('f1') })
    expect(renameProject(local, FIRST_PROJECT_ID, '   ')).toBe(false)
    expect(renameProject(local, FIRST_PROJECT_ID, '  Beach house ')).toBe(true)
    expect(readIndex(local).projects).toEqual([{ ...row(FIRST_PROJECT_ID, 'Beach house') }])
    expect(local.writes.map(([key]) => key)).toEqual([PROJECTS_KEY])
  })

  it('the starting project: the session one if listed, else the one changed last', () => {
    const index = { version: 1 as const, projects: [row('house', 'A', 1), row('b', 'B', 9), row('c', 'C', 3)] }
    expect(startingProject(index, 'c').id).toBe('c')
    expect(startingProject(index, 'zz').id).toBe('b')
    expect(startingProject(index, null).id).toBe('b')
  })
})

// The v22a fix round: a reviewer's scenarios, each failing before its fix.
/** Makes storage throw (a full quota) for the writes `refused` picks. */
function refuse(local: Local, refused: (key: string, value: string) => boolean) {
  local.setItem.mockImplementation((key: string, value: string) => {
    if (refused(key, value)) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    local.writes.push([key, value])
    local.items.set(key, value)
  })
}
const NOT_SWITCHED = 'Not switched: this project could not be saved. Export it first.'
const NEWER = 'This project list was made by a newer version'
const heightIn = (local: Local, key: string) => JSON.parse(local.items.get(key)!).levels[0].height
const twoProjects = (first = 2, second = 1) =>
  fakeLocal({ [STORAGE_KEY]: houseText('f1'), [projectKey('b')]: houseText('f2'), [PROJECTS_KEY]: indexText([row('house', 'My house', first), row('b', 'Barn', second)]) })

describe('a save that failed is not dropped by a switch', () => {
  it('Open after a failed autosave is refused, the edit stays on screen, and the next try saves it', async () => {
    const local = twoProjects()
    const one = await tab(local, fakeSession('house'))
    refuse(local, (key) => key === STORAGE_KEY)
    one.edit(3.7)
    vi.advanceTimersByTime(300)
    expect(one.messages()).toContain('Could not save the house in this browser')
    expect(one.save.openProject('b')).toBe(false)
    expect(one.messages()).toContain(NOT_SWITCHED)
    expect(one.save.openProjectId()).toBe('house')
    expect(one.useHouse.getState().doc.levels[0].height).toBe(3.7)
    // Room again: the switch writes the unsaved edit first, then opens.
    refuse(local, () => false)
    expect(one.save.openProject('b')).toBe(true)
    expect(heightIn(local, STORAGE_KEY)).toBe(3.7)
  })

  it('Open with a pending edit whose flush throws is refused', async () => {
    const local = twoProjects()
    const one = await tab(local, fakeSession('house'))
    refuse(local, (key) => key === STORAGE_KEY)
    one.edit(3.7)
    expect(one.save.openProject('b')).toBe(false)
    expect(one.useHouse.getState().doc.levels[0].height).toBe(3.7)
    expect(one.save.openProjectId()).toBe('house')
  })

  it('Duplicate of the open project is refused after a failed save, and creates nothing', async () => {
    const local = twoProjects()
    const one = await tab(local, fakeSession('house'))
    refuse(local, (key) => key === STORAGE_KEY)
    one.edit(3.7)
    vi.advanceTimersByTime(300)
    expect(one.save.duplicateOne('house')).toBe(false)
    expect(readIndex(local).projects).toHaveLength(2)
    expect(one.useHouse.getState().doc.levels[0].height).toBe(3.7)
  })

  it('New and Import are refused after a failed save, and create nothing', async () => {
    const local = fakeLocal({ [STORAGE_KEY]: houseText('f1') })
    const one = await tab(local)
    refuse(local, (key) => key === STORAGE_KEY)
    one.edit(3.7)
    vi.advanceTimersByTime(300)
    expect(one.save.newProject()).toBe(false)
    await one.save.importFile(new File([houseText('porch')], 'porch.json'))
    expect(one.useHouse.getState().doc.levels[0].height).toBe(3.7)
    expect(one.save.openProjectId()).toBe(FIRST_PROJECT_ID)
    expect(readIndex(local).projects.map((p) => p.id)).toEqual([FIRST_PROJECT_ID])
    expect(one.messages()).not.toContain('House imported')
  })

  it('a failed save is still unsaved: a later switch, with room again, writes it first', async () => {
    const local = twoProjects(1, 2)
    const one = await tab(local)
    expect(one.save.openProjectId()).toBe('b')
    refuse(local, (key) => key === projectKey('b'))
    one.edit(3.7)
    vi.advanceTimersByTime(300)
    refuse(local, () => false)
    expect(one.save.openProject('house')).toBe(true)
    expect(heightIn(local, projectKey('b'))).toBe(3.7)
  })

  it('the next change retries a failed save', async () => {
    const local = fakeLocal({ [STORAGE_KEY]: houseText('f1') })
    const one = await tab(local)
    refuse(local, (key) => key === STORAGE_KEY)
    one.edit(3.7)
    vi.advanceTimersByTime(300)
    refuse(local, () => false)
    one.edit(3.8)
    vi.advanceTimersByTime(300)
    expect(heightIn(local, STORAGE_KEY)).toBe(3.8)
  })

  it('deleting the open project after a failed save is refused, and nothing is deleted', async () => {
    const local = twoProjects(1, 2)
    const one = await tab(local)
    refuse(local, (key) => key === projectKey('b'))
    one.edit(3.7)
    vi.advanceTimersByTime(300)
    expect(one.save.deleteOne('b', 'Barn')).toBe(false)
    expect(one.save.openProjectId()).toBe('b')
    expect(one.useHouse.getState().doc.levels[0].height).toBe(3.7)
    expect(local.items.has(projectKey('b'))).toBe(true)
    expect(readIndex(local).projects.map((p) => p.id)).toEqual(['house', 'b'])
  })
})

describe('an index a newer build made is never written', () => {
  const future = JSON.stringify({
    version: 2,
    projects: [{ id: 'house', name: 'Cottage', key: STORAGE_KEY, changed: 5 }, { id: 'b', name: 'Barn', key: projectKey('b'), changed: 3 }, { id: 'x', shape: 'new' }],
    extra: 1,
  })
  const futureLocal = () => fakeLocal({ [STORAGE_KEY]: houseText('f1'), [projectKey('b')]: houseText('f2'), [PROJECTS_KEY]: future })

  it('lists the rows this build can read and ignores the rest', () => {
    expect(readIndex(futureLocal()).projects).toEqual([row('house', 'Cottage', 5), row('b', 'Barn', 3)])
    // Any shape, as long as it says a later version.
    expect(readIndex(fakeLocal({ [STORAGE_KEY]: '{}', [PROJECTS_KEY]: '{"version":3,"list":{}}' })).projects).toEqual([row('house', 'My house')])
  })

  it('autosave writes the house key and leaves the index as it was', async () => {
    const local = futureLocal()
    const one = await tab(local, fakeSession('house'))
    expect(local.writes).toEqual([])
    one.edit(3.2)
    vi.advanceTimersByTime(300)
    expect(heightIn(local, STORAGE_KEY)).toBe(3.2)
    expect(local.items.get(PROJECTS_KEY)).toBe(future)
  })

  it('New, Import, Duplicate, Rename and Delete say so and change nothing', async () => {
    const local = futureLocal()
    const before = new Map(local.items)
    const one = await tab(local, fakeSession('house'))
    expect(one.save.newProject()).toBe(false)
    await one.save.importFile(new File([houseText('porch')], 'porch.json'))
    expect(one.save.duplicateOne('b')).toBe(false)
    expect(one.save.renameOne('b', 'Shed')).toBe(false)
    expect(one.save.deleteOne('b', 'Barn')).toBe(false)
    expect(one.save.deleteOne('house', 'Cottage')).toBe(false)
    expect(local.items).toEqual(before)
    expect(local.removeItem).not.toHaveBeenCalled()
    expect(one.save.openProjectId()).toBe('house')
    expect(one.messages()).toEqual([NEWER])
  })

  it('the index functions refuse to write it', () => {
    const local = futureLocal()
    expect(() => createProject(local, 'New', houseText('f3'))).toThrow(NewerIndexError)
    expect(() => renameProject(local, 'b', 'Shed')).toThrow(NewerIndexError)
    expect(() => deleteProject(local, 'b')).toThrow(NewerIndexError)
    expect(() => touch(local, 'b')).toThrow(NewerIndexError)
    expect(local.writes).toEqual([])
    expect(local.removeItem).not.toHaveBeenCalled()
  })
})

describe('delete is checked before it switches', () => {
  it('the open project 1, renamed since the confirm: refused, still open, nothing written', async () => {
    const local = twoProjects()
    const one = await tab(local, fakeSession('house'))
    expect(one.save.deleteOne('house', 'Old name')).toBe(false)
    expect(one.save.openProjectId()).toBe('house')
    expect(Object.keys(one.useHouse.getState().doc.floors)).toEqual(['f1'])
    expect(local.items.has(STORAGE_KEY)).toBe(true)
    expect(local.writes).toEqual([])
    expect(one.messages()).toEqual(['Not deleted: the project was renamed meanwhile'])
  })
})

describe('an unreadable house keeps a copy, per project', () => {
  const bad = '{"version":99,"walls":{}}'
  const unreadableP2 = (copy: string) =>
    fakeLocal({ [STORAGE_KEY]: houseText('f1'), [projectKey('b')]: bad, [unreadableKey('b')]: copy, [PROJECTS_KEY]: indexText([row('house', 'My house', 1), row('b', 'Barn', 2)]) })

  it('a different text already in the copy key: the new one is kept beside it, neither replaced', async () => {
    const local = unreadableP2('older copy')
    const one = await tab(local)
    expect(one.save.openProjectId()).toBe('b')
    expect(local.items.get(unreadableKey('b'))).toBe('older copy')
    const beside = [...local.items.keys()].filter((key) => key.startsWith(`${unreadableKey('b')}:`))
    expect(beside).toHaveLength(1)
    expect(local.items.get(beside[0])).toBe(bad)
    expect(one.messages()).toEqual(['Saved house could not be read: a copy was kept'])
    one.edit(3.2)
    vi.advanceTimersByTime(300)
    expect([...local.items.values()]).toContain(bad)
    expect(local.items.get(unreadableKey('b'))).toBe('older copy')
  })

  it('the same text already kept: no second copy', async () => {
    const local = unreadableP2(bad)
    await tab(local)
    expect(local.writes).toEqual([])
  })

  it('a copy that cannot be stored: saving is held, the text stays, switching is refused', async () => {
    const local = unreadableP2('')
    refuse(local, (key) => key.startsWith(unreadableKey('b')))
    const one = await tab(local)
    expect(one.save.openProjectId()).toBe('b')
    expect(one.messages()).toEqual(['Saved house could not be read; changes are not saved until it is exported or deleted'])
    one.edit(3.2)
    vi.advanceTimersByTime(5000)
    expect(local.items.get(projectKey('b'))).toBe(bad)
    expect(one.save.openProject('house')).toBe(false)
    expect(one.messages()).toContain(NOT_SWITCHED)
    expect(one.save.newProject()).toBe(false)
    expect(local.items.get(projectKey('b'))).toBe(bad)
    expect(one.save.openProjectId()).toBe('b')
  })

  it('a held project can still be deleted: the tab opens another, then deletes it', async () => {
    const local = unreadableP2('')
    refuse(local, (key) => key.startsWith(unreadableKey('b')))
    const one = await tab(local)
    one.edit(3.2)
    expect(one.save.deleteOne('b', 'Barn')).toBe(true)
    expect(one.save.openProjectId()).toBe('house')
    expect(local.items.has(projectKey('b'))).toBe(false)
    // Saving works again for the project now open.
    one.edit(3.3)
    vi.advanceTimersByTime(300)
    expect(heightIn(local, STORAGE_KEY)).toBe(3.3)
  })

  it('project 1 at startup, copy stored: as before, the first save writes over it', async () => {
    const local = fakeLocal({ [STORAGE_KEY]: bad })
    const one = await tab(local)
    one.edit(3.2)
    vi.advanceTimersByTime(300)
    expect(local.items.get(UNREADABLE_STORAGE_KEY)).toBe(bad)
    expect(heightIn(local, STORAGE_KEY)).toBe(3.2)
  })

  it('project 1 at startup, copy refused: house-builder:doc is never written', async () => {
    const local = fakeLocal({ [STORAGE_KEY]: bad })
    refuse(local, (key) => key.startsWith(UNREADABLE_STORAGE_KEY))
    const one = await tab(local)
    one.edit(3.2)
    vi.advanceTimersByTime(5000)
    expect(local.items.get(STORAGE_KEY)).toBe(bad)
    expect(local.writes).toEqual([])
  })

  it('opening another unreadable project whose copy is refused says so and stays', async () => {
    const local = unreadableP2('')
    local.items.set(PROJECTS_KEY, indexText([row('house', 'My house', 2), row('b', 'Barn', 1)]))
    refuse(local, (key) => key.startsWith(unreadableKey('b')))
    const one = await tab(local)
    expect(one.save.openProject('b')).toBe(false)
    expect(one.save.openProjectId()).toBe('house')
    expect(one.messages()).toEqual(['"Barn" could not be read'])
  })
})
