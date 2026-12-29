// View mode (SPEC v8.1 Q6): what entering and leaving do, what is drawn, what the HUD offers and
// that nothing in the scene can be picked.
import { act } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SLAB_THICKNESS, WALL_HEIGHT } from '../../core/constants'
import { selectedClip, startPlacing, usePlacing } from '../../core/groupActions'
import { handleClipboard, handleKeyDown, handleRightClick } from '../../core/keyboard'
import { useHouse } from '../../core/store'
import type { HouseDoc, Selection } from '../../core/types'
import { useUI } from '../../core/ui'
import { Hud } from '../../hud/Hud'
import { setLevelPanel, useLevelCard } from '../../hud/levelCardStore'
import { groundSubscribers } from '../../scene/groundPointer'
import { HoverTracker } from '../../scene/highlight/HoverTracker'
import { useHover } from '../../scene/highlight/hoverStore'
import { setRefParams } from '../../scene/refMode'
import { useOpeningGhost } from '../openings/ghostStore'
import { names } from '../bar/testBar'
import { RoofsLayer } from '../roofs/RoofsLayer'
import { docWith } from '../walls/testDocs'
import { isMesh, mountScene, worldBox, type Rig } from '../walls/testRig'
import { WallsLayer } from '../walls/WallsLayer'
import { enterView, leaveView, setViewSlice, toggleViewRoofs } from './view'
import { ViewLock } from './ViewLock'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

const wall = (id: string): Selection => ({ kind: 'wall', id })

/** Three walls on the ground, one on level 1 and a flat roof on the ground. */
function house(): HouseDoc {
  const doc = docWith({ a: [-2, -2, 2, -2], b: [2, -2, 2, 2], c: [2, 2, -2, 2], up: [-2, 0, 2, 0] })
  doc.levels.push({ id: 'l1', height: WALL_HEIGHT })
  doc.walls.up.levelId = 'l1'
  doc.roofs.r = {
    id: 'r',
    levelId: 'ground',
    style: 'flat',
    nodes: [{ x: 5, z: 0 }, { x: 8, z: 0 }, { x: 8, z: 3 }],
    bulges: [0, 0, 0],
    pitchDeg: 30,
    pitchDegB: 30,
    ridgeAlongFirstEdge: true,
    overhangs: [0, 0, 0],
    baseOffset: 0,
    slabThickness: 0.3,
    slopes: { kind: 'membrane', color: '#b9ab97' },
    ends: { kind: 'plaster', color: 'chalk' },
  }
  return doc
}

const ui = () => useUI.getState()

beforeEach(() => {
  useHouse.getState().load(house())
  useUI.setState({ viewing: null, tool: 'select', activeLevelId: 'ground', cutaway: 'up', selection: null, selected: [], toasts: [] })
})
afterEach(() => {
  leaveView()
  setRefParams(null)
})

describe('entering and leaving', () => {
  it('shows the top level with roofs, and comes back with nothing selected', () => {
    useUI.setState({ tool: 'wall', cutaway: 'down' })
    enterView()
    expect(ui().viewing).toMatchObject({ slice: 'l1', roofs: true })
    expect([ui().tool, ui().activeLevelId, ui().cutaway, ui().selected]).toEqual(['select', 'l1', 'up', []])
    leaveView()
    expect(ui().viewing).toBeNull()
    expect([ui().tool, ui().activeLevelId, ui().cutaway, ui().selected, ui().selection]).toEqual(['wall', 'ground', 'down', [], null])
  })

  it('brings back a group of 3', () => {
    ui().setSelected([wall('a'), wall('b'), wall('c')])
    enterView()
    expect(ui().selected).toEqual([])
    leaveView()
    expect(ui().selected).toEqual([wall('a'), wall('b'), wall('c')])
    expect(ui().selection).toBeNull()
  })

  it('brings back a lone selection as the selection, a room too', () => {
    const doc = docWith({ n: [-2, -2, 2, -2], e: [2, -2, 2, 2], s: [2, 2, -2, 2], w: [-2, 2, -2, -2] })
    useHouse.getState().load(doc)
    const room: Selection = { kind: 'room', id: 'x', levelId: 'ground', at: { x: 0, z: 0 } }
    ui().setSelection(room)
    enterView()
    leaveView()
    expect(ui().selection).toEqual(room)
  })

  it('drops what no longer exists', () => {
    ui().setSelected([wall('a'), wall('b')])
    enterView()
    const doc = house()
    delete doc.walls.a
    useHouse.getState().load(doc)
    leaveView()
    expect(ui().selection).toEqual(wall('b'))
  })

  it('does nothing the second time', () => {
    useUI.setState({ tool: 'wall' })
    enterView()
    setViewSlice('ground')
    enterView()
    expect(ui().viewing).toMatchObject({ slice: 'ground', was: { tool: 'wall', activeLevelId: 'ground' } })
  })

  it('never happens in reference mode', () => {
    setRefParams({ name: 'cottage', view: 0 })
    enterView()
    expect(ui().viewing).toBeNull()
  })

  it('cancels a group being placed and closes the level card', () => {
    ui().setSelection(wall('a'))
    startPlacing({ clip: selectedClip().clip, verb: 'Paste', levels: {}, leftOut: 0 })
    setLevelPanel({ panel: 'card', levelId: 'ground' })
    enterView()
    expect(usePlacing.getState().placing).toBeNull()
    expect(useLevelCard.getState().open).toBeNull()
  })

  it('takes away the preview of a door being dragged', () => {
    useOpeningGhost.getState().show({ wallId: 'a', offset: 1, movingId: 'door' })
    enterView()
    expect(useOpeningGhost.getState().ghost).toBeNull()
  })

  it('drops a toast that would still edit the house', () => {
    ui().toast('Level 1 deleted', { label: 'Undo', run: () => {} })
    ui().toast('Saved')
    enterView()
    expect(ui().toasts.map((t) => t.message)).toEqual(['Saved'])
  })

  it("keeps the column tool's chosen height", () => {
    ui().setColumnSettings({ height: 1.2 })
    enterView()
    leaveView()
    expect(ui().columnSettings.height).toBe(1.2)
  })

  it('picks the slice and the roofs without touching what editing returns to', () => {
    enterView()
    setViewSlice('ground')
    toggleViewRoofs()
    expect([ui().viewing?.slice, ui().activeLevelId, ui().viewing?.roofs, ui().cutaway]).toEqual(['ground', 'ground', false, 'roofOff'])
    setViewSlice('nowhere')
    expect(ui().viewing?.slice).toBe('ground')
    toggleViewRoofs()
    expect(ui().cutaway).toBe('up')
    setViewSlice('l1')
    leaveView()
    expect(ui().activeLevelId).toBe('ground')
  })
})

describe('keys and the clipboard while viewing', () => {
  const press = (key: string, extra: Partial<Parameters<typeof handleKeyDown>[0]> = {}) =>
    handleKeyDown({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, repeat: false, target: null, preventDefault: () => {}, ...extra })

  it('starts no paste, and a right click deletes no point', () => {
    const copy = { text: '' }
    const event = {
      target: null,
      preventDefault: vi.fn(),
      clipboardData: { getData: () => copy.text, setData: (_: string, text: string) => void (copy.text = text) } as unknown as DataTransfer,
    }
    ui().setSelection(wall('a'))
    handleClipboard('copy', event)
    expect(copy.text).toContain('houseBuilderClip')
    enterView()
    handleClipboard('paste', event)
    expect(usePlacing.getState().placing).toBeNull()
    useUI.setState({ hoveredNode: { kind: 'roof', id: 'r', index: 0 } })
    handleRightClick()
    expect(useHouse.getState().canUndo).toBe(false)
  })

  it('commits nothing, so a drag released after V changes nothing', () => {
    const before = useHouse.getState().doc
    enterView()
    useHouse.getState().commit('Move floor point', (draft) => void delete draft.walls.a)
    expect(useHouse.getState().doc).toBe(before)
    expect(useHouse.getState().canUndo).toBe(false)
    leaveView()
    useHouse.getState().commit('Delete wall', (draft) => void delete draft.walls.a)
    expect(useHouse.getState().canUndo).toBe(true)
  })

  it('places nothing from a paste the browser answers after V', async () => {
    let answer: (text: string) => void = () => {}
    vi.stubGlobal('navigator', { clipboard: { readText: () => new Promise<string>((r) => (answer = r)), writeText: async () => {} } })
    try {
      const copy = { text: '' }
      ui().setSelection(wall('a'))
      handleClipboard('copy', {
        target: null,
        preventDefault: vi.fn(),
        clipboardData: { getData: () => '', setData: (_: string, text: string) => void (copy.text = text) } as unknown as DataTransfer,
      })
      vi.useFakeTimers()
      press('v', { ctrlKey: true })
      vi.runAllTimers()
      vi.useRealTimers()
      enterView()
      answer(copy.text)
      await Promise.resolve()
      await Promise.resolve()
      expect(usePlacing.getState().placing).toBeNull()
      leaveView()
      expect(usePlacing.getState().placing).toBeNull()
    } finally {
      vi.unstubAllGlobals()
      vi.useRealTimers()
    }
  })

  it('leaves the cutaway alone on C and steps the slice with PageDown', () => {
    enterView()
    press('c')
    expect(ui().cutaway).toBe('up')
    press('PageDown')
    expect([ui().viewing?.slice, ui().activeLevelId]).toEqual(['ground', 'ground'])
    press('PageDown')
    press('PageUp')
    expect(ui().viewing?.slice).toBe('l1')
  })
})

describe('the scene while viewing', () => {
  let rig: Rig
  /** meshes standing on level 1's floor or higher */
  const upstairs = () => rig.find(isMesh).filter((mesh) => worldBox(mesh).min.y > WALL_HEIGHT + SLAB_THICKNESS - 1e-6)

  beforeEach(async () => {
    vi.stubGlobal('window', new EventTarget())
    rig = await mountScene(
      <>
        <ViewLock />
        <WallsLayer />
        <RoofsLayer />
        <HoverTracker />
      </>,
    )
  })
  afterEach(async () => {
    await act(async () => leaveView())
    await rig.unmount()
    groundSubscribers.clear()
    vi.unstubAllGlobals()
  })

  const roofs = () => rig.find(isMesh).filter((mesh) => mesh.geometry && worldBox(mesh).min.x >= 4.9)
  const onWall: [number, number, number] = [2, WALL_HEIGHT, 0.5]

  it('shows level 1 from the top slice and hides it at the ground', async () => {
    expect(upstairs()).toHaveLength(0)
    await act(async () => enterView())
    expect(upstairs().length).toBeGreaterThan(0)
    await act(async () => setViewSlice('ground'))
    expect(upstairs()).toHaveLength(0)
  })

  it('draws walls whole, whatever the cutaway was', async () => {
    // The roof stands off to the east; everything else here is the walls.
    const wallTops = () =>
      Math.max(...rig.find(isMesh).map((mesh) => worldBox(mesh)).filter((box) => box.min.x < 4).map((box) => box.max.y))
    await act(async () => useUI.setState({ cutaway: 'down' }))
    expect(wallTops()).toBeLessThan(WALL_HEIGHT)
    await act(async () => enterView())
    await act(async () => setViewSlice('ground'))
    expect(wallTops()).toBeCloseTo(WALL_HEIGHT)
  })

  it('hides roofs when they are switched off', async () => {
    await act(async () => enterView())
    expect(roofs()).toHaveLength(1)
    await act(async () => toggleViewRoofs())
    expect(roofs()).toHaveLength(0)
  })

  it('picks and hovers nothing, and picks again after leaving', async () => {
    await act(async () => enterView())
    await act(async () => setViewSlice('ground'))
    await rig.click(onWall)
    expect(ui().selected).toEqual([])
    await rig.send('Move', onWall)
    await rig.frame()
    expect(useHover.getState().hover).toBeNull()
    await act(async () => leaveView())
    await rig.click(onWall)
    expect(ui().selection).toEqual(wall('b'))
  })
})

describe('the HUD while viewing', () => {
  /**
   * A server render reads each store's first state, so the current one is poured into that object for the
   * length of the render.
   */
  function html(): string {
    const stores = [useUI, useHouse] as const
    const restore = stores.map((store) => {
      const first = store.getInitialState() as object
      const saved = { ...first }
      Object.assign(first, store.getState())
      return () => Object.assign(first, saved)
    })
    const markup = renderToStaticMarkup(<Hud />)
    restore.forEach((undo) => undo())
    return markup
  }
  /** The names in the storeys and in the top bar are words; the buttons that page a line sideways have none. */
  const labels = (markup: string) => names(markup).filter(Boolean)

  it('offers Display, where View mode is, beside the editing words', () => {
    const markup = html()
    expect(labels(markup)).toEqual(expect.arrayContaining(['Display', 'Undo', '+ Storey']))
    // v57 (SPEC v57 rule 1): the row is words, and has no Select.
    expect(markup).toContain('role="toolbar"')
    expect(markup).toContain('>Room</button>')
  })

  it('keeps only the camera switch, view, roofs, blur, grid and the slices', () => {
    enterView()
    const markup = html()
    expect(labels(markup)).toEqual(['Orbit', 'Plan', 'Elevation', 'Walk', 'View mode', 'Roofs', 'Blur', 'Upstairs', 'Ground'])
    expect(markup).not.toContain('options-card')
    expect(markup).not.toContain('role="toolbar"')
    expect(markup).toMatch(/aria-pressed="true"[^>]*>Upstairs</)
  })

  it('shows only Ground for a house of one storey', () => {
    useHouse.getState().load(docWith({}))
    enterView()
    expect(html().match(/level-button/g)).toHaveLength(1)
    expect(html()).toContain('>Ground</button>')
  })
})
