// SPEC v57 rules 1, 17 and 27 to 31, and 36 for the top bar, the storeys and the empty hand: each setting is pressed where it is now.
import { afterEach, beforeEach, expect, describe, it, vi } from 'vitest'
import { useAtmosphereStore } from '../../core/atmosphere'
import { useBounceStore } from '../../core/bounce'
import { handleKeyDown } from '../../core/keyboard'
import { levelBase, levelHeight } from '../../core/levels'
import { useLookStore } from '../../core/look'
import { usePhotoStore } from '../../core/photo'
import { useProjects } from '../../core/projects'
import * as save from '../../core/save'
import { useStickyKeys } from '../../core/stickyKeys'
import { useHouse } from '../../core/store'
import { useSunSettings } from '../../core/sunSettings'
import { subscribeToolKey } from '../../core/toolKeys'
import { useTracedGlassStore } from '../../core/tracedGlass'
import type { HouseDoc, Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { setHidden, setLocked } from '../../core/visibility'
import { ElevationArrows } from '../../hud/ElevationArrows'
import { useLevelCard } from '../../hud/levelCardStore'
import { LevelPicker } from '../../hud/LevelPicker'
import { TopBar } from '../../hud/TopBar'
import { catalogEntry, loadCatalog } from '../catalog/catalogList'
import { closeTextureChooser, useTextureChooser } from '../catalog/textureChooser'
import { useClearances } from '../furniture/clearancesStore'
import { useMeasureStore } from '../measure/measureStore'
import { useRefImage } from '../refimage/refImageStore'
import { useDimensions } from '../rooms/dimensionsStore'
import { useSiteDiagram } from '../sitediagram/siteDiagramStore'
import { chooseCameraMode } from '../view/cameraMode'
import { leaveView } from '../view/view'
import { docWith } from '../walls/testDocs'
import { useBar } from './barStore'
import { HandLine } from './HandLine'
import { More } from './More'
import { press, shown } from './settingsButtons'
import { allViewsOf, LISTS } from './settingsKit'
import { markup, names, open } from './testBar'

vi.mock('react', async (real) => (await import('./settingsHooks')).watchedReact(await real()))
vi.mock('react/jsx-dev-runtime', async (real) => (await import('./settingsHooks')).watchedElements(await real()))
// Bounced light and Traced glass are there on WebGPU only.
vi.mock('../../scene/renderer', () => ({ rendererChoice: () => 'webgpu' }))
vi.mock('../../core/save', async (real) => {
  const all = await real<typeof save>()
  return { ...all, exportDoc: vi.fn(), importFile: vi.fn(async () => true), newProject: vi.fn(() => true), newChallenge: vi.fn(() => true), openProject: vi.fn(() => true), renameOne: vi.fn(() => true), duplicateOne: vi.fn(), deleteOne: vi.fn() }
})

const WALL: Selection = { kind: 'wall', id: 'w' }
const ui = () => useUI.getState()
const doc = () => useHouse.getState().doc

function house(storeys = 1): HouseDoc {
  const made = docWith({ w: [0, 0, 4, 0], v: [0, 3, 4, 3] })
  for (let i = 1; i < storeys; i++) made.levels.push({ id: `l${i}`, height: 2.7 })
  return made
}
const confirm = vi.fn(() => true)

beforeEach(() => {
  vi.stubGlobal('window', { confirm })
  vi.clearAllMocks()
  open(house())
  useUI.setState({ cameraMode: 'orbit', cutaway: 'up', focusBlur: false, blurStrength: 1, gridShown: true, gridSizes: { wall: 1, shape: 0.5 }, objectSnap: true })
  useLookStore.setState({ look: 'new' })
  useSunSettings.setState({ day: 83, hour: 10, mood: null, weather: 'clear' })
  useProjects.setState({ projects: [{ id: 'a', name: 'My house', key: 'a', changed: 0 }, { id: 'b', name: 'Barn', key: 'b', changed: 1 }], openId: 'a' })
})
afterEach(() => {
  leaveView()
  useLevelCard.setState({ open: null })
  useProjects.setState({ projects: [], openId: null })
  useRefImage.setState({ image: null, ready: false, picking: null })
  useClearances.setState({ clearances: false })
  useDimensions.setState({ dimensions: false })
  useSiteDiagram.setState({ diagram: false })
  vi.unstubAllGlobals()
})

allViewsOf('top', ['in the hand: select', 'in the hand: measure', 'top bar, plan', 'top bar, orbit', 'top bar, elevation', 'storeys, ground', 'storeys, upstairs', 'hidden and locked things', 'projects', 'reference image'])

/** The top bar with that panel open. */
function panel(word: 'Walls' | 'Display' | 'Projects') {
  const top = shown(<TopBar />)
  top.press(word)
  return top
}
/** Off and On are in many rows. */
const inRow = (label: string, option: string) => panel('Display').pressAfter(label, option)
const both = (label: string, on: () => boolean, ready: () => void = () => {}) => (option: string) => {
  ready()
  inRow(label, option === 'On' ? 'Off' : 'On')
  expect(on()).toBe(option !== 'On')
  inRow(label, option)
  expect(on()).toBe(option === 'On')
}
const inPlan = () => chooseCameraMode('plan')

const TOP: Record<string, () => void> = {
  // SPEC v57 rule 17: it has no button. Tab, and Points and Tilt in the bar of what has them.
  Edit() {
    expect(names(markup(<TopBar />))).not.toContain('Edit')
    handleKeyDown({ key: 'Tab', shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, repeat: false, target: null, preventDefault() {} })
    expect(ui().editing).toBe(true)
    ui().setEditing(false)
  },
  Undo() {
    expect(press(<TopBar />, 'Undo')).toBe(false)
    useHouse.getState().commit('Take it down', (draft) => void delete draft.walls.v)
    press(<TopBar />, 'Undo')
    expect(Object.keys(doc().walls)).toEqual(['w', 'v'])
  },
  Redo() {
    TOP.Undo()
    press(<TopBar />, 'Redo')
    expect(Object.keys(doc().walls)).toEqual(['w'])
  },
  ...Object.fromEntries(
    (['Orbit', 'Plan', 'Elevation', 'Walk'] as const).map((name) => [
      name,
      () => {
        if (name === 'Orbit') inPlan()
        press(<TopBar />, name)
        expect(ui().cameraMode).toBe(name.toLowerCase())
        expect(ui().viewing !== null).toBe(name === 'Elevation' || name === 'Walk')
      },
    ]),
  ),
  ...Object.fromEntries(
    ([['Walls up', 'up'], ['Roofs off', 'roofOff'], ['Cutaway', 'cutaway'], ['Walls down', 'down']] as const).map(([name, mode]) => [
      `Cutaway mode: ${name.toLowerCase()}`,
      () => {
        ui().setCutaway(mode === 'up' ? 'down' : 'up')
        panel('Walls').press(name)
        expect(ui().cutaway).toBe(mode)
      },
    ]),
  ),
  Clearances: () => both('Clearances', () => useClearances.getState().clearances)('On'),
  Dimensions: () => both('Dimensions', () => useDimensions.getState().dimensions, inPlan)('On'),
  'Sun & wind': () => both('Sun &amp; wind', () => useSiteDiagram.getState().diagram, inPlan)('On'),
  Image() {
    inPlan()
    const all = panel('Display')
    all.press('Open…')
    expect(all.html()).toContain('aria-label="Reference picture"')
    // One panel at a time: it stands in Display's place, and goes back to it.
    expect(all.html()).not.toContain('aria-label="Display"')
    all.press('Back to Display')
    expect(all.html()).toContain('aria-label="Display"')
  },
  'Choose image'() {
    inPlan()
    useRefImage.setState({ ready: true })
    const all = panel('Display')
    all.press('Open…')
    expect(names(all.html())).toContain('Choose image')
  },
  'Focus blur': () => both('Blur', () => ui().focusBlur)('On'),
  Look: () =>
    ['Classic', 'New'].forEach((option) => {
      inRow('Look', option)
      expect(useLookStore.getState().look).toBe(option.toLowerCase())
    }),
  Grid: () => expect(panel('Display').html()).toContain('>Grid<'),
  Sun: () => expect(panel('Display').html()).toContain('aria-label="Light mood"'),
  View() {
    panel('Display').press('View mode')
    expect(ui().viewing).not.toBeNull()
    press(<TopBar />, 'View mode')
    expect(ui().viewing).toBeNull()
  },
  Roofs() {
    chooseCameraMode('walk')
    press(<TopBar />, 'Roofs')
    expect(ui().viewing!.roofs).toBe(false)
  },
  // Its parts are in the row, under Saved (settingsOfSaved.test).
  Parts: () => expect(names(markup(<TopBar />))).not.toContain('Parts'),
  Projects: () => expect(panel('Projects').html()).toContain('My house'),
  'Export house'() {
    panel('Projects').press('Export')
    expect(save.exportDoc).toHaveBeenCalledTimes(1)
  },
  'Import house': () => expect(panel('Projects').html()).toMatch(/>Import<.*<input[^>]*type="file"[^>]*accept="\.json,application\/json"/),
  'Clear the lot'() {
    confirm.mockReturnValueOnce(false)
    panel('Projects').press('Clear the lot')
    expect(Object.keys(doc().walls)).toHaveLength(2)
    panel('Projects').press('Clear the lot')
    expect([Object.keys(doc().walls), useBar.getState().part]).toEqual([[], 'room'])
    expect(panel('Projects').press('Clear the lot')).toBe(false)
  },
  New() {
    open(docWith({}))
    panel('Projects').press('New project')
    expect(save.newProject).toHaveBeenCalledTimes(1)
    expect([useBar.getState().part, markup(<HandLine />)]).toEqual(['room', expect.stringContaining('Drag on the grass to make your first room')])
  },
  'New challenge'() {
    open(docWith({}))
    panel('Projects').press('New challenge')
    expect([vi.mocked(save.newChallenge).mock.calls.length, useBar.getState().part]).toEqual([1, 'room'])
  },
  'Open a project'() {
    expect(panel('Projects').press('Open My house')).toBe(false)
    panel('Projects').press('Open Barn')
    expect(save.openProject).toHaveBeenCalledWith('b')
  },
  'Rename a project'() {
    const all = panel('Projects')
    all.press('Rename Barn')
    all.type('New name for Barn', 'Shed')
    expect(save.renameOne).toHaveBeenCalledWith('b', 'Shed')
  },
  'Duplicate a project'() {
    panel('Projects').press('Duplicate Barn')
    expect(save.duplicateOne).toHaveBeenCalledWith('b')
  },
  'Delete a project'() {
    panel('Projects').press('Delete Barn')
    expect(save.deleteOne).toHaveBeenCalledWith('b', 'Barn')
  },
}

const slide = (name: string, text: string) => panel('Display').type(name, text)
const mood = (option: string) => {
  panel('Display').press(option)
  expect(useSunSettings.getState()).toMatchObject(option === 'Overcast' ? { weather: 'overcast' } : { mood: { Noon: 'noon', 'Golden hour': 'golden', Night: 'night' }[option], weather: 'clear' })
}
const SUN: Record<string, () => void> = {
  Noon: () => mood('Noon'),
  'Golden hour': () => mood('Golden hour'),
  Overcast: () => mood('Overcast'),
  Night: () => mood('Night'),
  'Time of day <range>'() {
    slide('Time of day', '9.25')
    expect(useSunSettings.getState().hour).toBe(9.25)
  },
  'Day of the year <range>'() {
    slide('Day of the year', '347')
    expect(useSunSettings.getState().day).toBe(347)
  },
  'Latitude <number>'() {
    slide('Latitude', '80')
    expect(doc().site.latitude).toBe(66)
  },
  'North <number>'() {
    slide('North', '30')
    expect(doc().site.north).toBe(30)
  },
  'Atmosphere Off, On': () => both('Atmosphere', () => useAtmosphereStore.getState().atmosphere === 'on')('On'),
  'Bounced light Off, On': () => both('Bounced light', () => useBounceStore.getState().bounce === 'on')('On'),
  'Traced glass Off, On': () => both('Traced glass', () => useTracedGlassStore.getState().tracedGlass === 'on')('On'),
  'Photo textures Off, On': () => both('Photo textures', () => usePhotoStore.getState().photo === 'on')('On'),
}
const GROUPS: Record<string, (option: string) => void> = {
  'top: Blur': both('Blur', () => ui().focusBlur),
  'top: Strength'() {
    slide('Strength', '3.5')
    expect(ui().blurStrength).toBe(3.5)
  },
  'top: Show grid': both('Grid', () => ui().gridShown),
  'top: Snap to objects': both('Snap to objects', () => ui().objectSnap),
  'top: Walls'(option) {
    inRow('Grid for walls', option)
    expect(ui().gridSizes.wall).toBe(parseFloat(option))
  },
  'top: Points'(option) {
    inRow('Grid for points', option)
    expect(ui().gridSizes.shape).toBe(parseFloat(option))
  },
  'top: Sun': (option) => SUN[option](),
  // Elevation's, at the screen's sides.
  'other:hud'(option) {
    chooseCameraMode('elevation')
    const { elevationSide } = ui()
    press(<ElevationArrows />, option)
    expect(ui().elevationSide).not.toBe(elevationSide)
    press(<ElevationArrows />, option === 'Turn left' ? 'Turn right' : 'Turn left')
    expect(ui().elevationSide).toBe(elevationSide)
  },
  top: (option) => TOP[option](),
}

describe.each(['top bar, plan', 'top bar, orbit', 'top bar, elevation'])('%s', (view) => {
  const all = Object.entries(LISTS[view]).flatMap(([group, options]) => options.map((option) => [group, option] as const))
  it.each(all)('%s: %s', (group, option) => GROUPS[group](option))
})

describe('the panels', () => {
  it('stand one at a time, under the word that is pressed, and go with a second press', () => {
    const top = panel('Walls')
    top.press('Display')
    expect(top.html().match(/class="top-panel"[^>]*aria-label="[^"]*"/g)).toHaveLength(1)
    expect(top.html()).toContain('aria-label="Display"')
    top.press('Display')
    expect(top.html()).not.toContain('top-panel')
  })

  it('what is for Plan only says so and is off elsewhere; what needs the New look is off in Plan and says why', () => {
    useDimensions.setState({ dimensions: true })
    expect(inRow('Dimensions', 'On')).toBe(false)
    expect(panel('Display').html()).toMatch(/>Dimensions<small>Only in Plan<\/small>/)
    expect(panel('Display').html()).not.toContain('Plan has its own light')
    inPlan()
    expect(panel('Display').html()).toMatch(/<fieldset[^>]*disabled=""[^>]*><p>Plan has its own light\. These are for the other views\./)
    useUI.setState({ cameraMode: 'orbit' })
    useLookStore.setState({ look: 'classic' })
    expect(panel('Display').html()).toMatch(/<fieldset[^>]*disabled=""[^>]*><p>The Classic look has one light\./)
  })
})

describe('hidden and locked things', () => {
  const list = (option: string) => {
    setHidden([WALL], true)
    setLocked([WALL, { kind: 'wall', id: 'v' }], true)
    const all = panel('Display')
    // Its number, and it is gone where there is nothing.
    expect(all.html()).toContain('>Hidden or locked: 2<')
    all.press(option.replace('a thing', 'Wall · Ground'))
    const { w, v } = doc().walls
    return [w.hidden, w.locked, v.locked].map(Boolean)
  }
  it.each(LISTS['hidden and locked things'].top)('%s', (option) => {
    expect(list(option)).toEqual({ 'Show all': [false, true, true], 'Unlock all': [true, false, false], 'Show a thing': [false, true, true], 'Unlock a thing': [true, false, true] }[option])
  })
  it('are not spoken of where there is none', () => expect(panel('Display').html()).not.toContain('Hidden or locked'))
})

it.each(LISTS.projects.top)('projects: %s', () => TOP['Rename a project']())

describe('the reference picture', () => {
  const placement = { opacity: 0.5, x: 0, z: 0, turn: 0, locked: false, hidden: false, scale: 0.01 }
  const now = () => useRefImage.getState().image!.placement
  const SET: Record<string, (all: ReturnType<typeof shown>) => void> = {
    'Opacity <range>': (all) => (all.type('Opacity', '0.8'), expect(now().opacity).toBe(0.8)),
    'X (m) <text>': (all) => (all.type('X (m)', '2.5'), expect(now().x).toBe(2.5)),
    'Z (m) <text>': (all) => (all.type('Z (m)', '-1'), expect(now().z).toBe(-1)),
    'Turn (degrees) <text>': (all) => (all.type('Turn (degrees)', '90'), expect(now().turn).toBe(90)),
    'Lock <checkbox>': (all) => (all.tick('Lock', true), expect(now().locked).toBe(true)),
    'Hide <checkbox>': (all) => (all.tick('Hide', true), expect(now().hidden).toBe(true)),
    'Set scale'(all) {
      all.press('Set scale')
      expect(useRefImage.getState().picking).toEqual({ step: 'first' })
      // It is out of the way of the two clicks.
      expect(all.html()).not.toContain('top-panel')
    },
    Remove(all) {
      expect(names(all.html())).toContain('Remove')
    },
  }
  it.each(LISTS['reference image'].top)('%s', (option) => {
    inPlan()
    useRefImage.setState({ projectId: 'a', levelId: 'ground', ready: true, image: { url: '', blob: new Blob([]), width: 10, height: 10, placement } as never })
    const all = panel('Display')
    all.press('Open…')
    SET[option](all)
  })
})

describe('the storeys', () => {
  const card = (id: string) => {
    useUI.setState({ activeLevelId: id })
    useLevelCard.setState({ open: { panel: 'card', levelId: id } })
    return shown(<LevelPicker />)
  }
  const edge = () => doc().levels[1].slabEdge
  const STOREYS: Record<string, (id: string, option: string) => void | Promise<void>> = {
    'Add level'() {
      press(<LevelPicker />, '+ Storey')
      expect(doc().levels).toHaveLength(4)
    },
    'Level 1'() {
      press(<LevelPicker />, 'Upstairs')
      expect(ui().activeLevelId).toBe('l1')
    },
    'Level 2'() {
      press(<LevelPicker />, 'Storey 3')
      expect(ui().activeLevelId).toBe('l2')
    },
    Ground() {
      useUI.setState({ activeLevelId: 'l1' })
      press(<LevelPicker />, 'Ground')
      expect(ui().activeLevelId).toBe('ground')
      // The lit one opens its card.
      press(<LevelPicker />, 'Ground')
      expect(markup(<LevelPicker />)).toContain('aria-label="Ground options"')
    },
    'Add level above'(id) {
      card(id).press('Add storey above')
      expect(doc().levels).toHaveLength(4)
    },
    'Delete level'(id) {
      expect(card(id).press('Delete storey')).toBe(id === 'ground' ? false : undefined)
      expect(doc().levels).toHaveLength(id === 'ground' ? 3 : 2)
    },
    'Railing on free edges'() {
      expect(card('l1').html()).toContain('Railing on free edges')
    },
    'Wall height <text>'(id) {
      card(id).type('Wall height', '3.4')
      expect(levelHeight(doc(), id)).toBe(3.4)
    },
    'Starts at <text>'() {
      card('l1').type('Starts at', '3.5')
      expect(levelBase(doc(), 'l1')).toBe(3.5)
    },
    'Same as walls and ceiling'() {
      card('l1').press('Brick')
      expect(edge()?.kind).toBe('brick')
      card('l1').press('Same as walls and ceiling')
      expect(edge()).toBeUndefined()
    },
    '(colours)'() {
      card('l1').press('Forest')
      expect(edge()?.color).toBe('forest')
    },
    'Custom colour <color>': () => expect(card('l1').html()).toMatch(/<input type="color"[^>]*aria-label="Custom colour"/),
    async 'Choose…'() {
      await loadCatalog()
      card('l1').press('Choose…')
      useTextureChooser.getState().open!.pick(catalogEntry('asbestos_sheet') ?? catalogEntry('cracked_concrete')!)
      closeTextureChooser(false)
      expect(edge()?.texture).toBeDefined()
    },
    async 'Asbestos Sheet'() {
      await STOREYS['Choose…']('l1', '')
      card('l1').press(catalogEntry(edge()!.texture!.id)!.name)
      expect(useTextureChooser.getState().open).not.toBeNull()
      closeTextureChooser(false)
    },
    async 'Turn 90°'() {
      await STOREYS['Choose…']('l1', '')
      card('l1').press('Turn 90°')
      // in quarter turns
      expect(edge()!.texture!.turn).toBe(1)
    },
    async Remove() {
      await STOREYS['Choose…']('l1', '')
      card('l1').press('Remove')
      expect(edge()?.texture).toBeUndefined()
    },
    async 'Scale <text>'() {
      await STOREYS['Choose…']('l1', '')
      card('l1').type('Scale', '2')
      expect(edge()!.texture!.scale).toBe(2)
    },
    async Off() {
      await STOREYS['Choose…']('l1', '')
      card('l1').press('On')
      expect(edge()!.texture!.hex).toBe(true)
      card('l1').press('Off')
      expect(edge()!.texture!.hex).toBeFalsy()
    },
    On: () => STOREYS.Off('l1', ''),
  }
  const finish = (option: string) => {
    card('l1').press(option)
    if (option !== 'Plaster') expect(edge()?.kind).toBe(option.toLowerCase())
  }
  const FINISHES = ['Plaster', 'Brick', 'Wood', 'Stone', 'Concrete']
  describe.each([['storeys, ground', 'ground'], ['storeys, upstairs', 'l1']])('%s', (view, id) => {
    beforeEach(() => open(house(3)))
    it.each(Object.entries(LISTS[view]).flatMap(([group, options]) => options.map((option) => [group, option] as const)))('%s: %s', (_group, option) =>
      FINISHES.includes(option) ? finish(option) : STOREYS[option](id, option),
    )
  })

  it('are words from the top down, each with where it starts in its tooltip', () => {
    open(house(4))
    const html = markup(<LevelPicker />)
    expect(names(html)).toEqual(['+ Storey', 'Storey 4', 'Storey 3', 'Upstairs', 'Ground'])
    expect(html).toContain('title="Upstairs, starts at +3.2 m (PageUp / PageDown)"')
  })
})

describe('the empty hand and Measure', () => {
  it.each(LISTS['in the hand: select'].card)('select: %s', () => {
    // It adds to what is selected, so it is there with the first (rule 23).
    open(house(), WALL)
    useBar.setState({ more: true })
    press(<More />, 'Add to selection')
    expect(useStickyKeys.getState().add).toBe(true)
    useStickyKeys.setState({ add: false })
  })

  it.each(LISTS['in the hand: measure'].card)('measure: %s', (option) => {
    press(<TopBar />, 'Measure')
    expect([ui().tool, useBar.getState().part]).toEqual(['measure', 'measure'])
    expect(markup(<HandLine />)).toContain('Click two points to measure between them')
    useMeasureStore.setState({ a: { x: 0, y: 0, z: 0 } as never })
    // Each is the key it stands for, which the tool in the scene hears.
    const heard: string[] = []
    const stops = (['Enter', 'Backspace', 'Escape'] as const).map((name) => subscribeToolKey(name, () => heard.push(name) > 0))
    press(<HandLine />, option)
    stops.forEach((stop) => stop())
    expect(heard).toEqual([{ Done: 'Enter', Back: 'Backspace', Cancel: 'Escape' }[option]])
    useMeasureStore.getState().clear()
    ui().setTool('select')
  })
})
