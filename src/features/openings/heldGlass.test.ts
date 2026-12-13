// v21 rule U2b: the glass a pasted lone window holds goes with the tool, a new copy, or a picked preset.
import { beforeEach, describe, expect, it } from 'vitest'
import { OPENING_PRESETS } from '../../core/constants'
import { copyText, pasteText } from '../../core/clipboard'
import { emptyDoc } from '../../core/doc'
import { cancelPlacing } from '../../core/groupActions'
import { useHouse } from '../../core/store'
import type { Glass, HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { useHeldGlass } from './heldGlass'
import { placeOpeningAt } from './placeOpening'

const glass: Glass = { pattern: 'ribs', size: 0.05, tint: 'blue', roughness: 0.1 }

function house(): HouseDoc {
  const doc = emptyDoc()
  doc.walls.w = {
    id: 'w',
    levelId: 'ground',
    a: { x: 0, z: 0 },
    b: { x: 10, z: 0 },
    bulge: 0,
    finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } },
  }
  doc.openings.x = {
    id: 'x',
    wallId: 'w',
    offset: 2,
    flip: false,
    frame: { kind: 'painted', color: '#f6f1e7' },
    leaf: { kind: 'wood', color: '#b98a5e' },
    ...structuredClone(OPENING_PRESETS.windowSmall),
    glass,
  }
  return doc
}

/** Copies the glass window, then pastes it: the opening tool holds its glass. */
function pasteGlassWindow(): void {
  const copy = copyText(useHouse.getState().doc, [{ kind: 'opening', id: 'x' }])!
  pasteText(copy.text)
}

const placedGlass = (at: number) => {
  const before = new Set(Object.keys(useHouse.getState().doc.openings))
  placeOpeningAt('w', at)
  const added = Object.values(useHouse.getState().doc.openings).find((o) => !before.has(o.id))
  return added?.glass
}

beforeEach(() => {
  cancelPlacing()
  useHeldGlass.setState({ glass: null })
  useHouse.getState().load(house())
  useUI.setState({ tool: 'select', activeLevelId: 'ground', selection: null, selected: [], toasts: [] })
})

describe('the glass a paste holds', () => {
  it('a placement right after paste takes the glass', () => {
    pasteGlassWindow()
    expect(useHeldGlass.getState().glass).toEqual(glass)
    expect(placedGlass(7)).toEqual(glass)
  })

  it('is let go when the tool changes away from the opening tool, so a window placed later takes none', () => {
    pasteGlassWindow()
    useUI.getState().setTool('select')
    expect(useHeldGlass.getState().glass).toBeNull()
    useUI.getState().setTool('opening')
    expect(placedGlass(7)).toBeUndefined()
  })

  it('is let go by Escape out of the opening tool (a tool change)', () => {
    pasteGlassWindow()
    useUI.setState({ tool: 'select' })
    expect(useHeldGlass.getState().glass).toBeNull()
  })

  it('is kept while the tool stays the opening tool', () => {
    pasteGlassWindow()
    useUI.getState().setOpeningPreset('windowSmall')
    expect(useHeldGlass.getState().glass).toEqual(glass)
  })

  it('is let go by a copy, so a copy that is not a lone glass window leaves nothing held', () => {
    pasteGlassWindow()
    expect(copyText(useHouse.getState().doc, [{ kind: 'wall', id: 'w' }])).not.toBeNull()
    expect(useHeldGlass.getState().glass).toBeNull()
    expect(placedGlass(7)).toBeUndefined()
  })

  it('is let go by a copy of a lone window too; the next paste holds its own', () => {
    pasteGlassWindow()
    copyText(useHouse.getState().doc, [{ kind: 'opening', id: 'x' }])
    expect(useHeldGlass.getState().glass).toBeNull()
    pasteGlassWindow()
    expect(useHeldGlass.getState().glass).toEqual(glass)
  })
})
