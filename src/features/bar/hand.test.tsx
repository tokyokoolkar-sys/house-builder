// v57 (SPEC v57 rules 1 to 7, 10 and 11): the row of names, what is in the hand, and the line where no strip is.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cancelPlacing, usePlacing } from '../../core/groupActions'
import { emptyDoc } from '../../core/doc'
import { handleKeyDown } from '../../core/keyboard'
import { useLastPointer } from '../../core/pointer'
import { useHouse } from '../../core/store'
import { subscribeToolKey } from '../../core/toolKeys'
import type { HouseDoc, ToolId } from '../../core/types'
import { useUI } from '../../core/ui'
import { OptionsCard } from '../../hud/OptionsCard'
import { Toolbar } from '../../hud/Toolbar'
import { useMeasureStore } from '../measure/measureStore'
import { armGarden } from '../site/gardenHand'
import { enterView, leaveView } from '../view/view'
import { choose, closeStrip, pressName, takePart, toggleChange, useBar } from './barStore'
import { KINDS, partRecord } from './kinds'
import type { KindFile } from './kinds/record'
import { ROW } from './kinds/row'
import { pickNew } from './looks'
import { SelectionBar } from './SelectionBar'
import { Strip } from './Strip'
import { barHouse, markup, names, open } from './testBar'

const bar = () => useBar.getState()
const ui = () => useUI.getState()
const press = (key: string) => handleKeyDown({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, repeat: false, target: null, preventDefault: () => {} })
/** The name lit in the row. */
const lit = () => [...markup(<Toolbar />).matchAll(/aria-pressed="true"[^>]*>([^<]*)</g)].map(([, name]) => name)
const below = () => markup(<Strip />)

beforeEach(() => {
  open(barHouse())
  ui().setOpeningPreset('door')
  useLastPointer.setState({ kind: 'mouse' })
})
afterEach(() => {
  leaveView()
  ui().setTool('select')
  cancelPlacing()
  useMeasureStore.getState().clear()
})

/** Saved is there only with a saved part (settingsOfSaved.test). */
const NAMES = ROW.filter(({ id }) => id !== 'saved')

describe('the row', () => {
  it('has the parts of a house in words, in their order, each with its key in its title', () => {
    const html = markup(<Toolbar />)
    expect(names(html).slice(0, -2)).toEqual(['Room', 'Wall', 'Door', 'Window', 'Floor', 'Roof', 'Stair', 'Railing', 'Column', 'Furniture', 'Paint', 'Garden', 'Shape'])
    for (const title of ['Room (3)', 'Door (4)', 'Window (4)', 'Railing (N)', 'Garden (O)', 'Shape (0)']) expect(html).toContain(`title="${title}"`)
    expect(html).not.toContain('<svg')
    expect(lit()).toEqual([])
  })

  it('a press takes the part and lights its name alone', () => {
    for (const { id, name, tool } of NAMES) {
      pressName(id, 1)
      // Garden's is that of its last picture.
      expect([lit(), ui().tool]).toEqual([[name], partRecord(id)?.tool?.() ?? tool])
    }
  })

  it('opens the strip of a part that has one, brings it back once closed, and empties the hand when there is nothing to bring back', () => {
    pressName('stair', 1)
    expect(bar().strip).toEqual({ mode: 'new', kind: 'stair' })
    closeStrip()
    pressName('stair', 1)
    expect(bar().strip).toEqual({ mode: 'new', kind: 'stair' })
    pressName('stair', 1)
    expect([ui().tool, bar().strip, lit()]).toEqual(['select', null, []])
    pressName('wall', 1)
    pressName('wall', 1)
    expect(ui().tool).toBe('select')
  })

  it('a quick double press and a key on the focused name leave it in the hand', () => {
    pressName('wall', 1)
    pressName('wall', 2)
    expect(lit()).toEqual(['Wall'])
    pressName('wall', 0)
    expect(lit()).toEqual(['Wall'])
  })
})

describe('the keys', () => {
  it('each take their part', () => {
    const taken = [...'23567890nfo', 'm'].map((key) => (press(key), [key, bar().part]))
    expect(taken).toEqual([
      ['2', 'wall'], ['3', 'room'], ['5', 'floor'], ['6', 'roof'], ['7', 'paint'], ['8', 'column'], ['9', 'stair'], ['0', 'shape'],
      ['n', 'railing'], ['f', 'furniture'], ['o', 'garden'], ['m', 'measure'],
    ]) // prettier-ignore
    press('1')
    expect([bar().part, ui().tool]).toEqual([null, 'select'])
  })

  it('4 is Door, and pressed again Window and Door in turn', () => {
    const seen = [1, 2, 3].map(() => (press('4'), [bar().part, ui().openingSpec.fill]))
    expect(seen).toEqual([['door', 'door'], ['window', 'glass'], ['door', 'door']])
    press('4')
    press('2')
    press('4')
    expect(bar().part).toBe('door')
  })

  it('4 in View mode is Door, whatever was in the hand before', () => {
    for (const part of ['door', 'window', 'stair'] as const) {
      takePart(part)
      enterView()
      press('4')
      expect([part, lit()]).toEqual([part, ['Door']])
    }
  })

  it('1 gives up a copy that waits to be placed, as Esc does', () => {
    usePlacing.setState({ placing: {} as never })
    press('1')
    expect([usePlacing.getState().placing, bar().part]).toEqual([null, null])
  })

  it('Esc empties the hand of any part, once its tool has nothing begun to give up', () => {
    for (const { id } of NAMES) {
      takePart(id)
      let begun = true
      const off = subscribeToolKey('Escape', () => begun && !(begun = false))
      press('Escape')
      expect([id, bar().part]).toEqual([id, id])
      press('Escape')
      expect([id, bar().part, ui().tool]).toEqual([id, null, 'select'])
      off()
    }
  })
})

describe('a name is not a tool', () => {
  it('Door and Window share one: each has what it placed last', () => {
    takePart('window')
    ui().setOpeningPreset('windowTall')
    ui().setOpeningSpec({ width: 1.1 })
    takePart('door')
    expect([lit(), ui().openingSpec.fill]).toEqual([['Door'], 'door'])
    takePart('window')
    expect(ui()).toMatchObject({ openingPreset: 'windowTall', openingSpec: { width: 1.1, height: 1.6 } })
  })

  it('and a window that comes into the hand another way, by a paste, lights Window', () => {
    ui().setTool('opening')
    expect(lit()).toEqual(['Door'])
    ui().setOpeningPreset('windowSmall')
    expect(lit()).toEqual(['Window'])
  })

  it('a tool taken by code lights the part it is of', () => {
    for (const [tool, name] of [['floor', 'Floor'], ['site', 'Garden'], ['stair', 'Stair']] satisfies [ToolId, string][]) {
      ui().setTool(tool)
      expect(lit()).toEqual([name])
    }
  })

  describe('a part whose things other tools draw too', () => {
    let drawnWith: ToolId = 'site'
    beforeEach(() => void (drawnWith = 'site'))
    const garden: KindFile = {
      parts: [
        {
          id: 'garden',
          places: ['floor', 'railing'],
          tools: ['floor', 'railing'],
          tool: () => drawnWith,
          strip: {
            noun: 'garden',
            how: 'Click the grass.',
            pictures: [
              { look: 'grass', name: 'Grass', file: null, group: 'Ground' },
              { look: 'picket', name: 'Picket', file: null, group: 'Fences' },
            ],
            useLook: () => 'grass',
            pick: (look) => armGarden(look === 'picket' ? 'fence:picket' : 'ground:lawn'),
            choices: [
              { value: 'one', name: 'One room' },
              { value: 'all', name: 'Whole storey' },
            ],
          },
        },
      ],
    }
    beforeEach(() => void KINDS.unshift(garden))
    afterEach(() => void KINDS.splice(KINDS.indexOf(garden), 1))

    it('stays lit with its own strip, whichever tool draws', () => {
      takePart('garden')
      ui().setTool('railing')
      expect([lit(), bar().strip]).toEqual([['Garden'], { mode: 'new', kind: 'garden' }])
      takePart('railing')
      expect([lit(), bar().strip]).toEqual([['Railing'], { mode: 'new', kind: 'railing' }])
    })

    it('keeps the tool that a picture of it armed, on every press', () => {
      takePart('garden')
      pickNew('garden', 'picket')
      expect([bar().part, ui().tool]).toEqual(['garden', 'railing'])
      closeStrip()
      pressName('garden', 1)
      expect([bar().part, ui().tool, bar().strip]).toEqual(['garden', 'railing', { mode: 'new', kind: 'garden' }])
      pickNew('garden', 'grass')
      expect([bar().part, ui().tool]).toEqual(['garden', 'floor'])
    })

    it('a picture pressed once the hand is empty takes the part with it, not the part whose tool it is', () => {
      takePart('garden')
      ui().setTool('select')
      pickNew('garden', 'picket')
      expect([lit(), ui().tool, bar().strip]).toEqual([['Garden'], 'railing', { mode: 'new', kind: 'garden' }])
    })

    it('is taken again with the tool of what was last picked, also right after the part whose tool that is', () => {
      drawnWith = 'railing'
      takePart('railing')
      takePart('garden')
      expect([lit(), ui().tool]).toEqual([['Garden'], 'railing'])
    })

    it('comes back from View mode under its own name, with the small button that was lit', () => {
      takePart('garden')
      pickNew('garden', 'picket')
      choose('all')
      enterView()
      expect(lit()).toEqual([])
      leaveView()
      expect([lit(), ui().tool, bar().strip, bar().choice]).toEqual([['Garden'], 'railing', { mode: 'new', kind: 'garden' }, 'all'])
    })

    it('has in its head the names of its groups and its small buttons, the first lit each time it is taken', () => {
      takePart('garden')
      expect(names(below()).slice(0, 5)).toEqual(['Ground', 'Fences', 'One room', 'Whole storey', 'Close'])
      const chosen = () => /aria-pressed="true">([^<]*)</.exec(below())?.[1]
      expect(chosen()).toBe('One room')
      choose('all')
      expect(chosen()).toBe('Whole storey')
      closeStrip()
      pressName('garden', 1)
      expect(chosen()).toBe('Whole storey')
      takePart('wall')
      takePart('garden')
      expect(chosen()).toBe('One room')
    })
  })
})

describe('where there is no strip', () => {
  const empty = (): HouseDoc => emptyDoc()

  it('Measure says how, with the buttons for a finger once a point is set, and has no card', () => {
    takePart('measure')
    expect(below()).toContain('Click two points to measure between them')
    expect(names(below())).toEqual([])
    useMeasureStore.getState().click({ x: 0, y: 0, z: 0 })
    expect(markupWithMeasure()).toEqual(['Done', 'Back', 'Cancel'])
    expect(markup(<OptionsCard />)).toBe('')
  })
  /** The measure store is none of those markup lends. */
  function markupWithMeasure(): string[] {
    const first = useMeasureStore.getInitialState()
    const saved = { ...first }
    Object.assign(first, useMeasureStore.getState())
    const found = names(below())
    Object.assign(first, saved)
    return found
  }

  it('Room says what to do on an empty lot and nothing once something stands', () => {
    open(empty())
    takePart('room')
    expect(below()).toContain('Drag on the grass to make your first room')
    expect(markup(<OptionsCard />)).toBe('')
    open(barHouse())
    takePart('room')
    expect(below()).toBe('')
  })

  it('Edit mode is said there while nothing is selected, and by the bar while something is', () => {
    ui().setEditing(true)
    expect(below()).toContain('Edit mode · Tab to leave')
    ui().setSelection({ kind: 'stair', id: 's' })
    expect(below()).toBe('')
  })

  it('what waits to be placed is said there, with the only way out a finger has', () => {
    usePlacing.setState({ placing: {} as never })
    expect(below()).toContain('Click to place')
    // A finger has neither R nor Esc.
    expect(names(below())).toEqual(['Turn', 'Cancel placing'])
    // The bar of what is selected has its Cancel.
    ui().setSelection({ kind: 'stair', id: 's' })
    expect(below()).toContain('Click to place')
    expect(names(below())).toEqual(['Turn'])
    expect(names(markup(<SelectionBar />))).toContain('Cancel placing')
    usePlacing.setState({ placing: null })
  })

  it('and nothing at all with an empty hand', () => {
    expect([below(), markup(<OptionsCard />)]).toEqual(['', ''])
  })
})

it('a part that has no record yet opens its old card, and one with pictures has none', () => {
  ui().setFloorMaterial('oak')
  for (const [id, title] of [['furniture', 'Furniture'], ['shape', 'Shape']] as const) {
    takePart(id)
    expect(markup(<OptionsCard />), id).toContain('options-card')
    expect(below(), title).toBe('')
  }
  for (const id of ['wall', 'column', 'stair', 'door', 'window', 'floor', 'roof', 'garden'] as const) {
    takePart(id)
    expect(markup(<OptionsCard />), id).toBe('')
  }
})

it('another house loaded leaves what is in the hand there', () => {
  takePart('railing')
  useHouse.getState().load(barHouse())
  expect(lit()).toEqual(['Railing'])
  toggleChange('railing')
})
