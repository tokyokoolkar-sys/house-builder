// SPEC v57 rule 36 for walls: every setting their cards of v56 had can still be reached (settingsKit).
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GROUND_LEVEL_ID } from '../../core/constants'
import { patched } from '../../core/editEach'
import { setPartKind } from '../../core/finishEdit'
import { DEFAULT_FINISH, NATURAL } from '../../core/finishes'
import { putBase } from '../../core/standing'
import { useHouse } from '../../core/store'
import type { Facade, HouseDoc, Side, Wall } from '../../core/types'
import { useUI } from '../../core/ui'
import { numberOf } from '../../scene/arrowTestKit'
import { WallPattern } from '../facade/card/WallPattern'
import { newFacade, setFacadePreset } from '../facade/facadeEdit'
import { insertWalls } from '../walls/graph'
import { smoothWall } from '../walls/smooth'
import { at, docWith } from '../walls/testDocs'
import { mountScene, type Rig } from '../walls/testRig'
import { drawnFields, withThickness } from '../walls/thickness'
import { WallArrows } from '../walls/WallArrows'
import { useWallSettings } from '../walls/wallSettings'
import { wallSkinOf } from '../walls/wallSkinPart'
import { takePart, useBar } from './barStore'
import { barThing } from './barThing'
import { SelectionBar } from './SelectionBar'
import { press, shown } from './settingsButtons'
import { pickColour, pickFinish, pickTexture, pressTexture, swatch, textured, typeScale, withColour, withFinish, withTexture } from './settingsColours'
import { madeBy, more } from './settingsFollow'
import { allViewsOf, FIRST_ROWS, LISTS, pressIn, testCards, typeIn, type Loose, type Setting } from './settingsKit'
import { Strip } from './Strip'
import { markup, names, open } from './testBar'
import { SkinHeader } from './WallMore'
import { WidePanel } from './WidePanel'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null, Edges: () => null }))
vi.mock('../../hud/controls', async (real) => (await import('./settingsControls')).watched(await real<typeof import('../../hud/controls')>()))
vi.mock('react', async (real) => (await import('./settingsHooks')).watchedReact(await real()))
vi.mock('react/jsx-dev-runtime', async (real) => (await import('./settingsHooks')).watchedElements(await real()))

const doc = () => useHouse.getState().doc
const wall = () => doc().walls.w
/** The wall after this, which is taken back. */
function after(change: () => void): Wall {
  const before = doc()
  change()
  const made = wall()
  useHouse.setState({ doc: before })
  return made
}

let rig: Rig | null = null
/** A number typed at a handle. */
async function typeAt(handle: string, value: number) {
  rig = await mountScene(<WallArrows />)
  await act(async () => numberOf(handle).ask(value))
}

/** More from the other side of the wall: its lines begin with the side one sees. */
const moreFrom = (side: Side) => {
  useBar.setState({ sides: { w: side } })
  return more()
}
/** The swatch, which begins on the side one sees: Side A at first. */
const SEEN = 'Wall'
const seen = (own: Wall, change: (finish: Wall['finish']['left']) => Wall['finish']['left']): Wall => ({ ...own, finish: { ...own.finish, left: change(own.finish.left) } })

const band = (side: Side): Setting<Wall> => ({
  place: 'More, Lower band',
  set: (option) => pressIn(moreFrom(side), 'Lower band, this side', option),
  old: (own, option) => {
    const { [side]: now, ...rest } = own.band ?? {}
    if (option === 'On') return { ...own, band: { ...rest, [side]: now ?? { height: 1, finish: { kind: 'brick', color: NATURAL.wall.brick } } } }
    return patched(own, { band: Object.keys(rest).length > 0 ? rest : undefined })
  },
})

const skin = (which: 'ends' | 'top'): Setting<Wall> => ({
  place: `More, ${which}`,
  ready: { [which]: { kind: 'wood', color: 'sage' } },
  set: (option) => pressIn(<SkinHeader walls={[wall()]} which={which} />, which === 'ends' ? 'Ends' : 'Top', option),
  old: (own) => patched(own, { [which]: undefined }),
})

const LOUVRES: Facade = newFacade('louvreV')
const pattern = <WallPattern wallId="w" side="left" />
const facade = (own: Wall, patch: Partial<Facade>): Wall => ({ ...own, facade: { ...own.facade, left: patched({ ...own.facade!.left! }, patch) } })
const facadeNumber = (label: string, key: 'gap' | 'depth' | 'size' | 'spacing', value: number): Setting<Wall> => ({
  place: `the wide panel, ${label}`,
  set: () => typeIn(pattern, label, value),
  old: (own) => facade(own, { [key]: value }),
})

const wearing: Partial<Wall> = { finish: { left: textured({ kind: 'plaster', color: 'chalk' }), right: DEFAULT_FINISH.wall() } }
const THICKNESS = 'Thickness <text>'

const SETTINGS: Record<string, Setting<Wall>> = {
  Thickness: {
    place: 'its handle, thickness, which offers the four under its field',
    set: (option) => typeAt('thickness', option === THICKNESS ? 0.25 : parseInt(option) / 100),
    old: (own, option) => patched(own, withThickness(doc(), own, option === THICKNESS ? 0.25 : parseInt(option) / 100)),
  },
  Height: { place: 'its handle, height', set: () => typeAt('height', 2.4), old: (own) => ({ ...own, low: 2.4 }) },
  'Stands at': {
    place: 'its handle, stands at',
    set: () => typeAt('stands', 0.5),
    old: (own) => {
      const next = { ...own }
      putBase(next, 0.5)
      return next
    },
  },
  Roof: {
    place: 'the bar, Up to roof',
    set: () => press(<SelectionBar />, 'Up to roof'),
    old: (own) => ({ ...own, toRoof: true }),
  },
  // Each is opened, and something set on it: that it is this part's.
  Part: {
    place: 'the bar has its two sides, More the rest',
    set: (option) => {
      if (option.startsWith('Side')) {
        const bar = swatch(SEEN)
        bar.press(option === 'Side A' ? 'This side' : 'Other side')
        return bar.press('Brick')
      }
      const card = shown(more())
      if (option === 'Facade') {
        card.press('Pattern, this side: None')
        return shown(<WidePanel />).press('Fins')
      }
      card.press(option === 'Lower band' ? 'Band, this side' : option)
      card.press(option === 'Lower band' ? 'On' : 'Brick')
    },
    old: (own, option) => {
      const brick = (finish: Wall['finish']['left']) => withFinish(finish, 'wall', 'Brick')
      if (option === 'Side A') return seen(own, brick)
      if (option === 'Side B') return { ...own, finish: { ...own.finish, right: brick(own.finish.right) } }
      if (option === 'Lower band') return { ...own, band: { ...own.band, left: own.band?.left ?? { height: 1, finish: { kind: 'brick', color: NATURAL.wall.brick } } } }
      // By the house's own function, which the picker of v56 called.
      if (option === 'Facade') return after(() => setFacadePreset('w', 'left', 'Fins'))
      return after(() => setPartKind(wallSkinOf('w', option === 'Ends' ? 'ends' : 'top'), 'brick'))
    },
  },
  Finish: { place: "the bar's colour, Finish", set: (option) => pickFinish(SEEN, option), old: (own, option) => seen(own, (finish) => withFinish(finish, 'wall', option)) },
  Colour: { place: "the bar's colour", set: (option) => pickColour(SEEN, option), old: (own, option) => seen(own, (finish) => withColour(finish, option)) },
  Texture: { place: "the bar's colour, Texture", set: (option) => pickTexture(SEEN, option), old: (own) => seen(own, withTexture) },
  'Hex tiling': {
    place: "the bar's colour, Texture",
    ready: wearing,
    async set(option) {
      // This one is so at first.
      if (option === 'On') await pressTexture(SEEN, 'Off')
      await pressTexture(SEEN, option)
    },
    old: (own, option) => seen(own, (finish) => textured(finish, { hex: option === 'On' })),
  },
  Scale: { place: "the bar's colour, Scale", ready: wearing, set: () => typeScale(SEEN, 2), old: (own) => seen(own, (finish) => textured(finish, { scale: 2 })) },
  'Lower band · Side A': band('left'),
  'Lower band · Side B': band('right'),
  'Band height': {
    place: 'More, Band height',
    set: () => typeIn(moreFrom('left'), 'Band height', 1.4),
    old: (own) => ({ ...own, band: { ...own.band, left: { ...own.band!.left!, height: 1.4 } } }),
  },
  Ends: skin('ends'),
  Top: skin('top'),
  Gap: facadeNumber('Gap', 'gap', 0.12),
  Depth: facadeNumber('Depth', 'depth', 0.09),
  Size: facadeNumber('Size', 'size', 0.07),
  Spacing: facadeNumber('Spacing', 'spacing', 0.4),
  'Over openings': { place: 'the wide panel', set: (option) => pressIn(pattern, 'Over openings', option), old: (own, option) => facade(own, { overOpenings: option === 'On' || undefined }) },
  Curve: {
    place: 'More, Make smooth',
    set: (option) => pressIn(more(), 'Curve', option),
    old: (own) => {
      const smooth = smoothWall(doc(), own.id)
      if (!('doc' in smooth)) throw new Error('nothing to follow')
      return smooth.doc.walls.w
    },
  },
  'Followed by': {
    place: 'More, Followed by',
    set: (option) => {
      const [follower] = Object.values(doc().followers ?? {})
      expect(follower).toBeDefined()
      // Remove is there where the wall is too low for any.
      if (option === 'Remove') useHouse.getState().commit('Low', (draft) => void (draft.walls.w.low = 0.3))
      pressIn(more(), 'Followed by', option === 'Remove' ? option : 'Columns')
      if (option === 'Remove') expect(Object.keys(doc().followers ?? {})).toEqual([])
      else expect(useUI.getState().selected.map(({ kind }) => kind)).toContain('column')
    },
    old: (own, option) => (option === 'Remove' ? { ...own, low: 0.3 } : own),
  },
}

const LOOSE: Record<string, Loose<Wall>> = {
  ...FIRST_ROWS,
  'Facade · Side B: None': { place: 'more', name: 'Pattern, other side: None' },
  'Turn 90°': {
    place: () => swatch(SEEN).html(),
    ready: wearing,
    press: () => {
      swatch(SEEN).press('Turn 90°')
      expect(wall().finish.left).toEqual(textured({ kind: 'plaster', color: 'chalk' }, { turn: 1 }))
    },
  },
  Remove: {
    place: () => swatch(SEEN).html(),
    ready: wearing,
    press: () => {
      swatch(SEEN).press('Remove')
      expect(wall().finish.left).toEqual({ kind: 'plaster', color: 'chalk' })
    },
  },
}

function house(change: Partial<Wall> = {}): HouseDoc {
  const made = docWith({ w: [0, 0, 6, 0] })
  Object.assign(made.walls.w, change)
  return made
}
function roofed(): HouseDoc {
  const made = docWith({ w: [0, 0, 6, 0] })
  made.roofs.r = {
    id: 'r',
    levelId: GROUND_LEVEL_ID,
    nodes: [at(0, 0), at(6, 0), at(6, 4), at(0, 4)],
    bulges: [0, 0, 0, 0],
    style: 'gable',
    pitchDeg: 35,
    pitchDegB: 35,
    ridgeAlongFirstEdge: true,
    overhangs: [0.3, 0.3, 0.3, 0.3],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: { kind: 'shingle', color: 'sage' },
    ends: { kind: 'plaster', color: 'chalk' },
  }
  return made
}
function besideAnother(): HouseDoc {
  const made = docWith({ up: [-3, 3, -3, 5], top: [-2, 6, 2, 6], w: [-3, 5, -2, 6] })
  made.walls.w.bulge = -0.25
  return made
}

const HOUSES: Record<string, HouseDoc> = {
  wall: house(),
  'wall under a pitched roof': roofed(),
  'wall, curved': house({ bulge: 0.4 }),
  'wall, edit mode': house(),
  'wall with a lower band': house({ band: { left: { height: 1, finish: { kind: 'brick', color: NATURAL.wall.brick } } } }),
  'wall with a facade that is no pattern': house({ facade: { left: LOUVRES } }),
  'wall that can follow the one beside it, edit mode': besideAnother(),
  'wall, floor, roof or room that is followed': madeBy(house(), 'wall-columns', 'w'),
}
const IN_THE_HAND = 'in the hand: wall'

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  rig = null
  vi.unstubAllGlobals()
})

allViewsOf('walls', [...Object.keys(HOUSES), IN_THE_HAND])

const CARDS = { houses: HOUSES, of: (made: HouseDoc) => made.walls.w, now: wall, settings: SETTINGS, loose: LOOSE }

testCards({
  ...CARDS,
  open(made, view) {
    open(made, { kind: 'wall', id: 'w' })
    useUI.setState({ editing: view.includes('edit mode') })
  },
})
// The other storey is there to be looked at from, and nothing more.
testCards({
  ...CARDS,
  houses: { wall: house(), 'wall, curved': HOUSES['wall, curved'] },
  again: 'seen from the storey above',
  open(made) {
    made.levels.push({ id: 'up', height: 3 })
    open(made, { kind: 'wall', id: 'w' })
    useUI.setState({ activeLevelId: 'up' })
  },
})

describe('a wall in the hand', () => {
  beforeEach(() => {
    open(house())
    useWallSettings.setState(useWallSettings.getInitialState())
    takePart('wall')
  })
  const placed = () => {
    const made = insertWalls(doc(), [[at(0, 3), at(4, 3)]], GROUND_LEVEL_ID, drawnFields(useWallSettings.getState()))
    if (!('doc' in made)) throw new Error('not placed')
    return Object.values(made.doc.walls).find(({ id }) => id !== 'w')!
  }

  it('Curve is a picture', () => {
    expect(LISTS[IN_THE_HAND]['card: Curve']).toEqual(['Curve'])
    expect(names(markup(<Strip />))).toContain('Curve')
  })

  it.each(LISTS[IN_THE_HAND]['card: Draw on'])('Draw on: %s, in the head of the strip', (option) => {
    useWallSettings.setState({ drawOn: option === 'Left' ? 'right' : 'left' })
    press(<Strip />, option === 'Centre' ? 'Middle' : option)
    expect(placed().offset ?? 0).toBeCloseTo({ Centre: 0, Left: 0.075, Right: -0.075 }[option]!, 3)
  })

  // Rule 12: it is not asked before placing.
  it.each(LISTS[IN_THE_HAND]['card: Thickness'])('Thickness: %s, set on the placed one, which the next takes after', async (option) => {
    const thickness = option === THICKNESS ? 0.25 : parseInt(option) / 100
    useHouse.getState().commit('Wall thickness', (draft) => void (draft.walls.w.thickness = 0.4))
    useUI.getState().setTool('select')
    useUI.getState().setSelection({ kind: 'wall', id: 'w' })
    await typeAt('thickness', thickness)
    expect(placed().thickness ?? 0.15).toBe(thickness)
  })

  // A wall is dragged out: these buttons of v56 were for what is drawn by points, and stood greyed in its card.
  it('Done, Back, Cancel and Turn did nothing for it', () => expect(LISTS[IN_THE_HAND].card).toEqual(['Done', 'Back', 'Cancel', 'Turn']))

  it('the bar goes on to the placed one', () => {
    useUI.setState({ tool: 'select' })
    useUI.getState().setSelection({ kind: 'wall', id: 'w' })
    expect(barThing()).toMatchObject({ kind: 'wall', id: 'w' })
  })
})
