// SPEC v57 rules 1, 4, 5, 8, 9, 12 and 36 for Saved and for what waits to be placed.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copyText, duplicate, pasteText } from '../../core/clipboard'
import { DEFAULT_FINISH } from '../../core/finishes'
import { cancelPlacing, clipCentre, commitClip, usePlacing } from '../../core/groupActions'
import { handleKeyDown } from '../../core/keyboard'
import { useHouse } from '../../core/store'
import type { HouseDoc, Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { Toolbar } from '../../hud/Toolbar'
import { placedBy } from '../../scene/placing/offset'
import { useOpeningSettings } from '../openings/openingSettings'
import { placeOpeningAt } from '../openings/placeOpening'
import { LAST_KEY, useParts, type Part } from '../repeat/parts'
import { addOpening, docWith } from '../walls/testDocs'
import { pressName, takePart, useBar } from './barStore'
import { HandLine } from './HandLine'
import { More } from './More'
import { SelectionBar } from './SelectionBar'
import { press, shown } from './settingsButtons'
import { allViewsOf, LISTS } from './settingsKit'
import { Strip } from './Strip'
import { markup, names, open } from './testBar'

vi.mock('react', async (real) => (await import('./settingsHooks')).watchedReact(await real()))
vi.mock('react/jsx-dev-runtime', async (real) => (await import('./settingsHooks')).watchedElements(await real()))

const WALL: Selection = { kind: 'wall', id: 'w' }
const DOOR: Selection = { kind: 'opening', id: 'd' }
function house(): HouseDoc {
  const doc = docWith({ w: [0, 0, 4, 0] })
  addOpening(doc, 'd', 'w', 2)
  return doc
}
const part = (id: string, name: string, text: string): Part => ({ id, name, text, savedAt: 0 })
const wallText = () => copyText(house(), [WALL])!.text
/** One that wants a storey the house has not. */
function twoStoreys(): string {
  const doc = house()
  doc.levels.push({ ...doc.levels[0], id: 'up' })
  doc.columns.c = { id: 'c', levelId: 'up', at: { x: 1, z: 1 }, section: 'square', width: 0.2, height: 3, finish: DEFAULT_FINISH.steel() }
  return copyText(doc, [WALL, { kind: 'column', id: 'c' }])!.text
}

const row = () => names(markup(<Toolbar />))
const strip = () => markup(<Strip />)
const framed = () => /data-look="([^"]*)"[^>]*aria-current="true"/.exec(strip())?.[1] ?? null
const waiting = () => usePlacing.getState().placing
const key = (name: string, held: { shiftKey?: boolean; ctrlKey?: boolean } = {}) =>
  handleKeyDown({ key: name, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, repeat: false, target: null, preventDefault() {}, ...held })
/** As the click does it (PlacingLayer). */
const place = (at: { x: number; z: number }) => {
  const { clip, verb, levels, turns = 0 } = waiting()!
  if (commitClip(verb, clip, placedBy(clipCentre(clip), turns, at), { freshIds: true, levels })) cancelPlacing()
}

const kept = new Map<string, string>()
beforeEach(() => {
  kept.clear()
  vi.stubGlobal('localStorage', { getItem: (name: string) => kept.get(name) ?? null, setItem: (name: string, text: string) => void kept.set(name, text) })
  vi.stubGlobal('HTMLElement', class {})
  open(house())
  usePlacing.setState({ placing: null, opening: null })
  useParts.setState({ parts: [part('a', 'Front', wallText()), part('b', 'Back', wallText())] })
})
afterEach(() => {
  vi.unstubAllGlobals()
  useParts.setState({ parts: [] })
})

allViewsOf('saved', ['a copy or a saved part to place', 'being saved as a part', 'saved parts'])

describe('a copy or a saved part to place', () => {
  const copyWaits = () => {
    open(house(), WALL)
    duplicate()
  }
  const PLACES: Record<string, () => void> = {
    'Cancel placing'() {
      press(<SelectionBar />, 'Cancel placing')
      expect(waiting()).toBeNull()
      // With nothing selected it is the line's.
      copyWaits()
      useUI.getState().setSelected([])
      press(<HandLine />, 'Cancel placing')
      expect(waiting()).toBeNull()
    },
    'Rotate left'() {
      press(<SelectionBar />, 'Turn left')
      expect(waiting()!.turns).toBe(3)
    },
    'Rotate right'() {
      press(<SelectionBar />, 'Turn right')
      expect(waiting()!.turns).toBe(1)
    },
  }
  it.each(LISTS['a copy or a saved part to place'].card)('%s', (option) => {
    copyWaits()
    PLACES[option]()
    // What it was copied from stays as it is: v56 turned that.
    expect(useHouse.getState().past).toEqual([])
  })

  it('R turns it, Shift+R the other way, and the line has a button for a finger', () => {
    copyWaits()
    key('r')
    key('r')
    key('R', { shiftKey: true })
    expect(waiting()!.turns).toBe(1)
    press(<HandLine />, 'Turn')
    expect(waiting()!.turns).toBe(2)
  })

  it('it lands as it was turned, on the grid', () => {
    copyWaits()
    key('r')
    place({ x: 0, z: 5 })
    const [{ a, b }] = Object.values(useHouse.getState().doc.walls).filter(({ id }) => id !== 'w')
    expect([a, b]).toEqual([{ x: 2, z: 3 }, { x: 2, z: 7 }])
    expect(Object.values(useHouse.getState().doc.openings)).toHaveLength(2)
  })

  it('a house that is no multiple of the grid across keeps its corners on it, whatever way it is turned', () => {
    open(docWith({ w: [0, 0, 4.05, 0], v: [0, 0, 0, 3] }), WALL, { kind: 'wall', id: 'v' })
    duplicate()
    key('r')
    place({ x: 0, z: 8 })
    const added = Object.values(useHouse.getState().doc.walls).filter(({ id }) => !['w', 'v'].includes(id))
    for (const { a, b } of added) for (const v of [a.x, a.z, b.x, b.z]) expect(Math.abs(v * 20 - Math.round(v * 20))).toBeLessThan(1e-6)
  })

  it('doors and windows alone say why there is no copy of them, by the key too', () => {
    const doc = house()
    addOpening(doc, 'e', 'w', 0.7, 'windowSmall')
    open(doc, DOOR, { kind: 'opening', id: 'e' })
    key('d', { ctrlKey: true })
    expect([waiting(), useUI.getState().toasts.map(({ message }) => message)]).toEqual([null, ['Doors and windows go with their wall']])
  })
})

describe('being saved as a part', () => {
  const begun = () => {
    open(house(), WALL)
    const more = shown(<More />)
    useBar.setState({ more: true })
    more.press('Save as part')
    return more
  }
  const PLACES: Record<string, () => void> = {
    'Part name <text>'() {
      expect(begun().html()).toMatch(/<input[^>]*aria-label="Part name"[^>]*value="Part 1"/)
    },
    Save() {
      begun().press('Save')
      expect(useParts.getState().parts.map(({ name }) => name)).toEqual(['Front', 'Back', 'Part 1'])
    },
    Cancel() {
      const more = begun()
      more.press('Cancel')
      expect([more.html().includes('Part name'), useParts.getState().parts.length]).toEqual([false, 2])
    },
  }
  it.each(LISTS['being saved as a part'].card)('%s', (option) => PLACES[option]())
})

describe('saved parts', () => {
  it.each(LISTS['saved parts'].top)('%s', (option) => {
    pressName('saved', 1)
    if (option === 'Place a part') {
      press(<Strip />, 'Front')
      expect([waiting()!.part, waiting()!.verb]).toEqual(['a', 'Place part'])
      place({ x: 0, z: 5 })
      expect(Object.keys(useHouse.getState().doc.walls)).toHaveLength(2)
      expect(useHouse.getState().past.map(({ label }) => label)).toEqual(['Place part 1 object'])
    } else {
      press(<Strip />, 'Delete Back')
      expect(useParts.getState().parts.map(({ id }) => id)).toEqual(['a'])
      expect([waiting(), framed(), useBar.getState().part]).toEqual([null, null, null])
      expect(names(strip()).some((name) => name.startsWith('Delete'))).toBe(false)
    }
  })

  it('one that was deleted by a slip comes back in its old place, also the last of them, and once only', () => {
    pressName('saved', 1)
    press(<Strip />, 'Front')
    press(<Strip />, 'Delete Front')
    const [toast] = useUI.getState().toasts
    expect([toast.message, toast.action!.label]).toEqual(['Deleted Front', 'Bring it back'])
    toast.action!.run()
    toast.action!.run()
    expect(useParts.getState().parts.map(({ id }) => id)).toEqual(['a', 'b'])
    for (const name of ['Back', 'Front']) {
      press(<Strip />, name)
      press(<Strip />, `Delete ${name}`)
    }
    expect(row()).not.toContain('Saved')
    useUI.getState().toasts.at(-1)!.action!.run()
    expect(useParts.getState().parts.map(({ id }) => id)).toEqual(['a'])
    expect(row()).toContain('Saved')
  })

  it('the name is there while there is one, and goes with the last, its strip too', () => {
    expect(row().slice(0, -2).at(-1)).toBe('Saved')
    pressName('saved', 1)
    press(<Strip />, 'Delete Back')
    press(<Strip />, 'Front')
    press(<Strip />, 'Delete Front')
    expect([row().includes('Saved'), useBar.getState().strip, useUI.getState().tool]).toEqual([false, null, 'select'])
  })

  it('a press on the name takes the newest at first, then the one used last, lights it, and lets go of what is selected', () => {
    useUI.getState().setSelected([WALL])
    pressName('saved', 1)
    expect([framed(), useBar.getState().part, useUI.getState().selected]).toEqual(['b', 'saved', []])
    press(<Strip />, 'Front')
    key('Escape')
    expect([waiting(), useBar.getState().part, framed()]).toEqual([null, null, null])
    // Its strip stays, as every part's does.
    expect(strip()).toContain('Pick one to place another.')
    expect(JSON.parse(kept.get(LAST_KEY)!)).toEqual({ id: 'a' })
    takePart('saved')
    expect(framed()).toBe('a')
    pressName('saved', 1)
    expect([waiting(), useBar.getState().strip]).toEqual([null, null])
  })

  it('once it is placed the hand is empty and the strip stays; another part or key takes the place of one that waits', () => {
    pressName('saved', 1)
    place({ x: 0, z: 5 })
    expect([useBar.getState().part, useBar.getState().strip, useUI.getState().selected.length]).toEqual([null, { mode: 'new', kind: 'saved' }, 1])
    for (const next of ['2', '1']) {
      takePart('saved')
      expect(waiting()).not.toBeNull()
      key(next)
      expect([waiting(), useBar.getState().part]).toEqual([null, next === '2' ? 'wall' : null])
    }
  })

  it('has Turn and Cancel for a finger', () => {
    pressName('saved', 1)
    press(<Strip />, 'Turn')
    expect(waiting()!.turns).toBe(1)
    press(<Strip />, 'Cancel')
    expect([waiting(), useBar.getState().part]).toEqual([null, null])
  })

  it('each is drawn from above from its own data', () => {
    pressName('saved', 1)
    const [drawing] = strip().match(/<svg class="part-plan".*?<\/svg>/)!
    // The wall and its door.
    expect(drawing.match(/<path/g)).toHaveLength(2)
  })

  it('one that cannot stand here is grey and says why, and is not taken; upstairs of a taller house it can', () => {
    useParts.setState({ parts: [part('a', 'Front', wallText()), part('t', 'Tower', twoStoreys()), part('x', 'Broken', '{')] })
    kept.set(LAST_KEY, JSON.stringify({ id: 't' }))
    pressName('saved', 1)
    expect([waiting(), useBar.getState().part, useUI.getState().toasts]).toEqual([null, null, []])
    expect(strip()).toContain('Pick one to place another. Tower: 1 more storey is needed above this one. Broken: it cannot be read any more.')
    const grey = [...strip().matchAll(/data-look="([^"]*)"[^>]*aria-disabled="true"/g)].map(([, look]) => look)
    expect(grey).toEqual(['t', 'x'])
    useHouse.getState().commit('Add storey', (draft) => void draft.levels.push({ ...draft.levels[0], id: 'up' }))
    press(<Strip />, 'Tower')
    expect(framed()).toBe('t')
  })

  it('a door by itself keeps its own colours, whatever the next new door has, which stays as it was (v57)', () => {
    const doc = house()
    Object.assign(doc.openings.d, { frame: { kind: 'metal', color: 'ink' }, leaf: { kind: 'painted', color: 'forest' } })
    const text = copyText(doc, [DOOR])!.text
    const placed = (offset: number) => {
      placeOpeningAt('w', offset)
      const { frame, leaf } = Object.values(useHouse.getState().doc.openings).at(-1)!
      return { frame, leaf }
    }
    const own = { frame: doc.openings.d.frame, leaf: doc.openings.d.leaf }
    open(docWith({ w: [0, 0, 12, 0] }))
    takePart('door')
    const used = structuredClone(useOpeningSettings.getState())
    const plain = placed(2)
    expect(plain).not.toEqual(own)
    pasteText(text)
    // The other name and back: what was pasted is still that.
    takePart('window')
    takePart('door')
    expect(placed(5)).toEqual(own)
    // Given up, it leaves nothing behind, and neither does its undo.
    pasteText(text)
    key('Escape')
    useHouse.getState().undo()
    takePart('door')
    expect(placed(8)).toEqual(plain)
    expect(useOpeningSettings.getState().door).toEqual(used.door)
  })

  it.each([
    ['pasted', (text: string) => pasteText(text)],
    ['saved', (text: string) => {
      useParts.setState({ parts: [part('x', 'Shop window', text)] })
      pressName('saved', 1)
    }],
  ])('a window that is %s keeps its colours, its glass, its glazing and its unit, and the next new one is as the one before (v57)', (_how, hold) => {
    const doc = docWith({ w: [0, 0, 4, 0] })
    addOpening(doc, 'd', 'w', 2, 'windowSmall')
    const own = {
      frame: { kind: 'metal', color: 'ink' },
      leaf: { kind: 'painted', color: 'forest' },
      glass: { pattern: 'ribs', size: 0.05, tint: 'bronze', roughness: 0.3 },
      glazing: 'fixed',
      unit: { kind: 'triple' },
    }
    Object.assign(doc.openings.d, own)
    const { text } = copyText(doc, [DOOR])!
    const placed = (offset: number) => {
      placeOpeningAt('w', offset)
      const { frame, leaf, glass, glazing, unit } = Object.values(useHouse.getState().doc.openings).at(-1)!
      return { frame, leaf, glass, glazing, unit }
    }
    open(docWith({ w: [0, 0, 16, 0] }))
    takePart('window')
    const before = placed(2)
    for (const [value, held] of Object.entries(own)) expect(before[value as keyof typeof own], value).not.toEqual(held)
    hold(text)
    expect(placed(6)).toEqual(own)
    key('Escape')
    takePart('window')
    expect(placed(10)).toEqual(before)
  })

  it('a door by itself waits on a wall under its own tool, and is Saved’s until another name is pressed', () => {
    useParts.setState({ parts: [part('a', 'Front', wallText()), part('d', 'Blue door', copyText(house(), [DOOR])!.text)] })
    pressName('saved', 1)
    expect([useUI.getState().tool, framed(), useBar.getState().part, waiting()]).toEqual(['opening', 'd', 'saved', null])
    expect(strip()).toContain('Click a wall to place it; R flips it.')
    press(<Strip />, 'Front')
    expect([useUI.getState().tool, framed(), useBar.getState().part]).toEqual(['select', 'a', 'saved'])
    press(<Strip />, 'Blue door')
    takePart('window')
    expect([usePlacing.getState().opening, useBar.getState().part, useBar.getState().strip]).toEqual([null, 'window', { mode: 'new', kind: 'window' }])
    // From the window's hand to a saved door: the same tool.
    takePart('saved')
    expect([useBar.getState().part, framed()]).toEqual(['saved', 'd'])
    press(<Strip />, 'Delete Blue door')
    expect([useUI.getState().tool, useBar.getState().part]).toEqual(['select', null])
  })
})
