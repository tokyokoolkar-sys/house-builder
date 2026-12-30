// SPEC v57 rule 36 for roofs, the dormers on them and the canopies along walls: every setting their cards of v56 had can still be reached
// (settingsKit). The old card offered all seven styles, so its list has the lines of each.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { patched } from '../../core/editEach'
import { DEFAULT_FINISH } from '../../core/finishes'
import { useHouse } from '../../core/store'
import type { Dormer, FollowPair, HouseDoc, Id, RoofShape, RoofStyle } from '../../core/types'
import { subscribeToolKey } from '../../core/toolKeys'
import { useUI } from '../../core/ui'
import { numberOf } from '../../scene/arrowTestKit'
import { derive } from '../follow/derive'
import { unlink } from '../follow/followEdit'
import { railingsForFreeEdges } from '../railings/railingEdit'
import { newDormer } from '../roofs/dormerEdit'
import { letGoDormer, takeDormer } from '../roofs/heldDormer'
import { asMansard } from '../roofs/mansard'
import { restyled } from '../roofs/restyle'
import { useRoofDraft } from '../roofs/roofDraft'
import { pickRoof } from '../roofs/roofHand'
import type { RoofReach } from '../roofs/roofReach'
import { newRoof } from '../roofs/room'
import { toolChoices } from '../roofs/toolChoices'
import { RoofsLayer } from '../roofs/RoofsLayer'
import { at, docWith } from '../walls/testDocs'
import { mountScene, type Rig } from '../walls/testRig'
import { More } from './More'
import { SelectionBar } from './SelectionBar'
import { press, shown } from './settingsButtons'
import { pickColour, pickFinish, pickTexture, pressTexture, swatch, textured, typeScale, withColour, withFinish, withTexture } from './settingsColours'
import { followerIn, madeBy, more } from './settingsFollow'
import { allViewsOf, FIRST_ROWS, LISTS, pressIn, testCards, typeIn, type Loose, type Setting } from './settingsKit'
import { takePart, toggleChange } from './barStore'
import { choose, useBar } from './barState'
import { ROOF_PICTURES } from './partPictures'
import { Strip } from './Strip'
import { markup, names, open } from './testBar'

vi.mock('@react-three/drei', () => ({ Html: () => null, Line: () => null, Edges: () => null }))
vi.mock('../../hud/controls', async (real) => (await import('./settingsControls')).watched(await real<typeof import('../../hud/controls')>()))
vi.mock('react', async (real) => (await import('./settingsHooks')).watchedReact(await real()))
vi.mock('react/jsx-dev-runtime', async (real) => (await import('./settingsHooks')).watchedElements(await real()))

const doc = () => useHouse.getState().doc
const mine = (house: HouseDoc) => Object.values(house.roofs).at(-1)!
const roof = () => mine(doc())
const pairOf = (own: RoofShape) => followerIn(doc(), own)?.pair

let rig: Rig | null = null

/** A picture of the strip pressed; `false`: it is grey, and the strip says why. */
function pressPicture(name: string): void | false {
  toggleChange('roof')
  const strip = shown(<Strip />)
  const done = strip.press(name)
  if (done === false) expect(strip.html()).toMatch(/needs/)
  return done
}
const NAMES: Record<RoofStyle, string> = { flat: 'Flat', gable: 'Gable', hip: 'Hip', mansard: 'Mansard', shed: 'Shed', butterfly: 'Butterfly', cone: 'Cone' }

/** Makes it a roof of one of these styles, as a hand does: a canopy's two are in More. */
function become(...styles: RoofStyle[]): void {
  const own = roof()
  const style = styleFor(own, styles)
  if (style === own.style) return
  if (pairOf(own) === 'wall-roof') pressIn(more(), 'Style', NAMES[style])
  else pressPicture(NAMES[style])
  expect(roof().style).toBe(style)
}
/** Its own where that is one of them; a canopy is flat or a shed. */
const styleFor = (own: RoofShape, styles: readonly RoofStyle[]): RoofStyle => (styles.includes(own.style) ? own.style : pairOf(own) === 'wall-roof' && styles.includes('shed') ? 'shed' : styles[0])
const was = (own: RoofShape, ...styles: RoofStyle[]): RoofShape => {
  const style = styleFor(own, styles)
  return style === own.style ? own : inStyle(own, style)
}
/** Dormers it leaves without a face to stand on go with it. */
const inStyle = (own: RoofShape, style: RoofStyle): RoofShape => {
  const { dormers, ...rest } = restyled(own, style)
  return dormers && ['gable', 'hip', 'shed'].includes(style) ? { ...rest, dormers } : rest
}

/** Its height and high side are its wall's to say, for the style and slope it has then (SPEC v48 rule 16). */
function byItsWall(own: RoofShape): RoofShape {
  const follower = followerIn(doc(), own)
  if (follower?.pair !== 'wall-roof') return own
  const house = { ...doc(), roofs: { ...doc().roofs, [own.id]: own } }
  return { ...own, ...derive(house, patched(follower, { style: own.style === 'shed' ? 'shed' : undefined })).parts[0] } as RoofShape
}

const PITCHED: RoofStyle[] = ['gable', 'hip', 'shed', 'butterfly', 'mansard', 'cone']
const BEAMED: RoofStyle[] = ['gable', 'shed', 'butterfly']
const ENDED: RoofStyle[] = ['flat', 'gable', 'shed', 'butterfly']

/** A number typed at a handle of the roof. */
async function ask(handle: string, value: number): Promise<void> {
  await rig?.unmount()
  rig = await mountScene(<RoofsLayer />)
  await act(async () => numberOf(handle).ask(value))
}
/** Typed at its handle; a canopy has none, and has it in More. */
async function size(handle: string, label: string, value: number): Promise<void> {
  if (pairOf(roof()) === 'wall-roof') typeIn(more(), label, value)
  else await ask(handle, value)
}

const SLOPES: Record<string, string> = { Shingle: 'shingle', Metal: 'metal', 'Clay tile': 'clayTile', Membrane: 'membrane' }
const BEAMS = { spacing: 0.6, size: 0.1, finish: { kind: 'wood', color: 'sand' } } as RoofShape['beams']

const SETTINGS: Record<string, Setting<RoofShape>> = {
  Style: {
    place: 'its pictures',
    set: (option) => pressPicture(option),
    old: (own, option) => (option === 'Cone' ? own : inStyle(own, option.toLowerCase() as RoofStyle)),
  },
  // The list has that of a floor's too, once it was unlinked.
  'Overhang · edge 1': {
    place: 'its handle, overhang',
    async set() {
      if (roof().follower) unlink(roof().follower!)
      await ask('wedge:0', 0.1)
    },
    old: (own) => patched(own, { follower: undefined, overhangs: [0.1, ...own.overhangs.slice(1)] }),
  },
  Overhang: { place: 'More, for one round a floor', set: () => typeIn(more(), 'Overhang', 0.1), old: (own) => ({ ...own, overhangs: own.nodes.map(() => 0.1) }) },
  'Above walls': { place: 'its handle, above walls', set: () => ask('above', 0.2), old: (own) => ({ ...own, baseOffset: 0.2 }) },
  Thickness: {
    place: 'its handle, thickness',
    async set() {
      become('flat')
      await size('top', 'Thickness', 0.35)
    },
    old: (own) => ({ ...was(own, 'flat'), slabThickness: 0.35 }),
  },
  Pitch: {
    place: 'its handle, slope',
    async set() {
      become('hip', 'shed')
      await size('pitch:a', 'Slope', 40)
    },
    old: (own) => ({ ...was(own, 'hip', 'shed'), pitchDeg: 40, pitchDegB: 40 }),
  },
  'Pitch A': {
    place: 'its handle, slope',
    async set() {
      become('gable', 'butterfly')
      await ask('pitch:a', 40)
    },
    old: (own) => ({ ...was(own, 'gable', 'butterfly'), pitchDeg: 40 }),
  },
  'Pitch B': {
    place: 'its handle, slope',
    async set() {
      become('gable', 'butterfly')
      await ask('pitch:b', 40)
    },
    old: (own) => ({ ...was(own, 'gable', 'butterfly'), pitchDegB: 40 }),
  },
  Break: {
    place: 'its handle, break',
    async set() {
      become('mansard')
      await ask('break', 1.2)
    },
    old: (own) => ({ ...was(own, 'mansard'), breakHeight: 1.2 }),
  },
  'Lower pitch': {
    place: 'its handle, slope',
    async set() {
      become('mansard')
      await ask('pitch:lower', 65)
    },
    old: (own) => ({ ...was(own, 'mansard'), pitchDeg: 65, pitchDegB: 65 }),
  },
  'Upper pitch': {
    place: 'its handle, slope',
    async set() {
      become('mansard')
      await ask('pitch:upper', 30)
    },
    old: (own) => ({ ...was(own, 'mansard'), pitchDegUpper: 30 }),
  },
  'High side': {
    place: 'More, High side',
    set(option) {
      become('shed')
      pressIn(more(), 'High side', option)
    },
    // The first is the one left out.
    old: (own, option) => {
      const now = patched(was(own, 'shed'), { highEdge: Number(option.slice(-1)) - 1 || undefined })
      // The slope a dormer stood on falls the other way then, and it goes.
      return option === 'Edge 3' ? patched(now, { dormers: undefined }) : now
    },
  },
  Points: {
    place: 'More, Corners',
    ready: { smooth: [true, false, false, false] },
    set(option) {
      become('flat')
      pressIn(more(), 'Corners', option === 'All points smooth' ? 'Smooth' : 'Sharp')
    },
    old: (own, option) => patched(was(own, 'flat'), { smooth: option === 'All points smooth' ? own.nodes.map(() => true) : undefined }),
  },
  'Smooth blend': {
    place: 'More, Smooth blend',
    ready: { smoothBlend: true },
    set(option) {
      become('flat')
      pressIn(more(), 'Smooth blend', option)
    },
    old: (own, option) => patched(was(own, 'flat'), { smoothBlend: option === 'On' ? true : undefined }),
  },
  Roundness: {
    place: 'More, Roundness',
    set() {
      become('flat')
      pressIn(more(), 'Smooth blend', 'On')
      typeIn(more(), 'Roundness', 0.6)
    },
    old: (own) => ({ ...was(own, 'flat'), smoothBlend: true, roundness: 0.6 }),
  },
  Ceiling: {
    place: 'More, Ceiling',
    set(option) {
      become(...PITCHED)
      // Open is what it is at first.
      if (option === 'Open') pressIn(more(), 'Ceiling', 'Flat')
      pressIn(more(), 'Ceiling', option)
    },
    old: (own, option) => patched(was(own, ...PITCHED), { ceiling: option === 'Flat' ? 'flat' : undefined }),
  },
  Beams: {
    place: 'More, Beams',
    set() {
      become(...BEAMED)
      pressIn(more(), 'Beams', 'On')
      expect(roof().beams).toBeDefined()
      pressIn(more(), 'Beams', 'Off')
    },
    old: (own) => was(own, ...BEAMED),
  },
  Spacing: {
    place: 'More, Beam spacing',
    ready: { beams: BEAMS },
    set() {
      become(...BEAMED)
      typeIn(more(), 'Beam spacing', 0.9)
    },
    old: (own) => ({ ...was(own, ...BEAMED), beams: { ...BEAMS!, spacing: 0.9 } }),
  },
  Size: {
    place: 'More, Beam size',
    ready: { beams: BEAMS },
    set() {
      become(...BEAMED)
      typeIn(more(), 'Beam size', 0.14)
    },
    old: (own) => ({ ...was(own, ...BEAMED), beams: { ...BEAMS!, size: 0.14 } }),
  },
  Dormers: {
    place: 'More, New dormer',
    set() {
      become(...PITCHED)
      pressIn(more(), 'Dormers', 'New dormer')
      expect(shown(more()).html()).toContain('Click the roof where the dormer')
    },
    old: (own) => was(own, ...PITCHED),
  },
  Room: {
    place: 'More, Follow room',
    set() {
      const before = doc()
      pressIn(more(), 'Room', 'Follow room')
      expect(pairOf(roof())).toBe('room-roof')
      useHouse.setState({ doc: before })
    },
    old: (own) => own,
  },
  Part: {
    place: "the bar's two colours",
    set(option) {
      if (option === 'Slopes') return pickFinish('Slopes', 'Metal')
      become(...ENDED)
      pickFinish('Ends', 'Stone')
    },
    old: (own, option) => {
      if (option === 'Slopes') return { ...own, slopes: withFinish(own.slopes, 'roof', 'Metal') }
      const now = was(own, ...ENDED)
      return { ...now, ends: withFinish(now.ends, 'wall', 'Stone') }
    },
  },
  Finish: {
    place: "the bar's colours, and More's for beams",
    // In a colour of its own, which stays whatever the finish.
    ready: { slopes: { kind: 'shingle', color: 'sage' }, ends: { kind: 'plaster', color: '#445566' }, beams: { ...BEAMS!, finish: { kind: 'wood', color: '#445566' } } },
    set(option) {
      if (option === 'Painted') {
        become(...BEAMED)
        return pressMore('Beams', option)
      }
      if (option === 'Membrane') become('flat')
      if (option in SLOPES) return pickFinish('Slopes', option)
      become(...ENDED)
      pickFinish('Ends', option)
    },
    old(own, option) {
      if (option === 'Painted') {
        const now = was(own, ...BEAMED)
        return { ...now, beams: { ...now.beams!, finish: { ...now.beams!.finish, kind: 'painted' } } }
      }
      const now = option === 'Membrane' ? was(own, 'flat') : option in SLOPES ? own : was(own, ...ENDED)
      return (option in SLOPES ? { ...now, slopes: { ...now.slopes, kind: SLOPES[option] } } : { ...now, ends: { ...now.ends, kind: option.toLowerCase() } }) as RoofShape
    },
  },
  Colour: { place: "the bar's colour", set: (option) => pickColour('Slopes', option), old: (own, option) => ({ ...own, slopes: withColour(own.slopes, option) }) },
  Texture: { place: "the bar's colour, Texture", set: (option) => pickTexture('Slopes', option), old: (own) => ({ ...own, slopes: withTexture(own.slopes) }) },
  'Hex tiling': {
    place: "the bar's colour, Texture",
    ready: { slopes: textured(DEFAULT_FINISH.slopes(false)) },
    async set(option) {
      if (option === 'On') await pressTexture('Slopes', 'Off')
      await pressTexture('Slopes', option)
    },
    old: (own, option) => ({ ...own, slopes: textured(own.slopes, { hex: option === 'On' }) }),
  },
  Scale: {
    place: "the bar's colour, Scale",
    ready: { slopes: textured(DEFAULT_FINISH.slopes(false)) },
    set: () => typeScale('Slopes', 2),
    old: (own) => ({ ...own, slopes: textured(own.slopes, { scale: 2 }) }),
  },
  ...ofTheDormer({
    // The side that is pulled moves and the other stays.
    Width: [() => ask('dormer-width:left', 1.6), (own) => ({ width: 1.6, at: { ...own.at, x: own.at.x + (1.6 - own.width) / 2 } })],
    'Front height': [() => ask('dormer-front', 1.1), () => ({ frontHeight: 1.1 })],
    Pitch: [() => typeIn(more(), 'Slope', 30), () => ({ pitchDeg: 30 })],
    Window: [(option) => pressIn(more(), 'Window', option), (_own, option) => ({ windowStyle: option.toLowerCase() as Dormer['windowStyle'] })],
    Panes: [(option) => typeIn(more(), option.replace(' <text>', ''), 1), (own, option) => ({ panes: { ...own.panes, [option.includes('across') ? 'across' : 'down']: 1 } })],
  }),
  'Dormer 1 > Style': {
    place: 'its pictures',
    set(option) {
      takeFirst()
      toggleChange('dormer')
      press(<Strip />, option)
    },
    // Less steep, down to where it meets the roof.
    old: (own, option) => dormerWith(own, option === 'Gable' ? {} : { style: 'shed', pitchDeg: 33 }),
  },
  'Dormer 1': {
    place: 'Delete in its bar',
    set() {
      takeFirst()
      press(<SelectionBar />, 'Delete')
    },
    old: (own) => patched(own, { dormers: undefined }),
  },
}

function takeFirst(): void {
  const { id, dormers } = roof()
  expect(takeDormer(id, dormers![0].id)).toBe(true)
}
const dormerWith = (own: RoofShape, change: Partial<Dormer>): RoofShape => ({ ...own, dormers: [{ ...own.dormers![0], ...change }] })
type OfDormer = [set: (option: string) => void | false | Promise<void>, old: (own: Dormer, option: string) => Partial<Dormer>]
function ofTheDormer(lines: Record<string, OfDormer>): Record<string, Setting<RoofShape>> {
  return Object.fromEntries(
    Object.entries(lines).map(([name, [set, old]]) => [
      `Dormer 1 > ${name}`,
      {
        place: 'the bar, More and the handles of a dormer that is held',
        set(option) {
          takeFirst()
          return set(option)
        },
        old: (own, option) => dormerWith(own, old(own.dormers![0], option)),
      } satisfies Setting<RoofShape>,
    ]),
  )
}
/** A finish in More: the first button of that name after the name of the picker. */
const pressMore = (_label: string, option: string) => press(more(), option)

const LOOSE: Record<string, Loose<RoofShape>> = {
  ...FIRST_ROWS,
  'Railing on free edges': {
    place() {
      become('flat')
      return shown(more()).html()
    },
    name: 'On free edges',
    press() {
      const { id } = roof()
      const made = railingsForFreeEdges(doc(), [{ kind: 'roof', id }])
      if (shown(<More />).press('On free edges') === false) return expect(typeof made).toBe('string')
      expect(Object.values(doc().railings).map(({ nodes }) => nodes)).toEqual((made as Exclude<typeof made, string>).map(({ nodes }) => nodes))
    },
  },
  'Turn 90°': {
    place: () => swatch('Slopes').html(),
    ready: { slopes: textured(DEFAULT_FINISH.slopes(false)) },
    press() {
      const before = roof().slopes
      swatch('Slopes').press('Turn 90°')
      expect(roof().slopes).toEqual(textured(before, { turn: 1 }))
    },
  },
  Remove: {
    place: () => swatch('Slopes').html(),
    ready: { slopes: textured(DEFAULT_FINISH.slopes(false)) },
    press() {
      swatch('Slopes').press('Remove')
      expect(roof().slopes).toEqual(DEFAULT_FINISH.slopes(false))
    },
  },
}

/** One roof over nothing, 12 by 8 m. */
function house(style: RoofStyle): HouseDoc {
  const made = docWith({})
  const flat = style === 'flat'
  const plain: RoofShape = {
    id: 'r',
    levelId: made.levels[0].id,
    nodes: [at(-6, -4), at(6, -4), at(6, 4), at(-6, 4)],
    bulges: [0, 0, 0, 0],
    style,
    pitchDeg: 45,
    pitchDegB: 45,
    ridgeAlongFirstEdge: true,
    overhangs: [0.3, 0.3, 0.3, 0.3],
    baseOffset: 0,
    slabThickness: 0.2,
    slopes: DEFAULT_FINISH.slopes(flat),
    ends: DEFAULT_FINISH.ends(flat),
  }
  made.roofs.r = style === 'mansard' ? asMansard(plain) : plain
  return made
}
function withDormer(): HouseDoc {
  const made = house('gable')
  made.roofs.r.dormers = [{ ...newDormer(made, made.roofs.r, at(0, 3), 'd'), width: 1.4, frontHeight: 1 }]
  return made
}
const wall = (bulge = 0): HouseDoc => {
  const made = docWith({ w: [0, 0, 6, 0] })
  made.walls.w.bulge = bulge
  return made
}
/** A drawn floor, or one on the storey over it. */
function floored(up: boolean): HouseDoc {
  const made = docWith({})
  made.levels.push({ id: 'up', height: 3 })
  const levelId = up ? 'up' : made.levels[0].id
  made.floors.f = { id: 'f', levelId, nodes: [at(-3, -2), at(3, -2), at(3, 2), at(-3, 2)], finish: DEFAULT_FINISH.floor('oak'), height: 0, sideFinish: DEFAULT_FINISH.wall() }
  return made
}
/** A roof that sits exactly on a room, by itself. */
function onRoom(): HouseDoc {
  const made = docWith({ a: [-6, -4, 6, -4], b: [6, -4, 6, 4], c: [6, 4, -6, 4], d: [-6, 4, -6, -4] })
  made.roofs.r = { ...house('gable').roofs.r, levelId: made.levels[0].id }
  return made
}
const along = (made: HouseDoc, pair: FollowPair, source: Id) => madeBy(made, pair, source)

const HOUSES: Record<string, HouseDoc> = {
  'wall, made by Follow: Roof': along(wall(), 'wall-roof', 'w'),
  'wall under a pitched roof, made by Follow: Roof': along(wall(), 'wall-roof', 'w'),
  'wall, curved, made by Follow: Roof': along(wall(1), 'wall-roof', 'w'),
  'wall, edit mode, made by Follow: Roof': along(wall(), 'wall-roof', 'w'),
  'roof, gable': house('gable'),
  'roof, flat': house('flat'),
  'roof, hip': house('hip'),
  'roof, shed': house('shed'),
  'roof, butterfly': house('butterfly'),
  'roof, mansard': house('mansard'),
  'roof with a dormer': withDormer(),
  'roof that does not follow its room': onRoom(),
  'drawn floor, made by Follow: Roof': along(floored(false), 'floor-roof', 'f'),
  'drawn floor upstairs, made by Follow: Roof': along(floored(true), 'floor-roof', 'f'),
}

beforeEach(() => vi.stubGlobal('window', new EventTarget()))
afterEach(async () => {
  await rig?.unmount()
  rig = null
  letGoDormer()
  vi.unstubAllGlobals()
})

const IN_THE_HAND = 'in the hand: roof'

allViewsOf('roofs', [...Object.keys(HOUSES), IN_THE_HAND])

testCards({
  houses: HOUSES,
  of: mine,
  now: roof,
  settings: Object.fromEntries(Object.entries(SETTINGS).map(([group, line]) => [group, { ...line, old: (own, option) => byItsWall(line.old(own, option)) } satisfies Setting<RoofShape>])),
  loose: LOOSE,
  open(made, view) {
    open(made, { kind: 'roof', id: mine(made).id })
    useUI.setState({ activeLevelId: mine(made).levelId, editing: view.includes('edit mode') })
  },
})

describe('a roof in the hand', () => {
  const list = LISTS[IN_THE_HAND] as Record<string, readonly string[]>
  const ui = () => useUI.getState()
  const press = (name: string) => shown(<Strip />).press(name)
  const REACHES: Record<string, string> = { Points: 'By corners', Room: 'One room', 'Whole level': 'Whole house' }
  const VALUES: Record<string, RoofReach> = { Points: 'corners', Room: 'room', 'Whole level': 'house' }
  const edited = (change: Partial<RoofShape>) => useHouse.getState().commit('Edit roof', (draft) => void Object.assign(Object.values(draft.roofs)[0], change))
  /** One that stands, its number changed by its handle or in More: the next takes after it (rule 12). */
  const taken = (change: Partial<RoofShape>, next: object) => () => {
    edited(change)
    expect(newRoof('n', { nodes: [at(0, 0), at(3, 0), at(3, 3)], bulges: [0, 0, 0] }, toolChoices())).toMatchObject(next)
  }
  const reach = (option: string) => {
    press(REACHES[option])
    expect(useBar.getState().choice).toBe(VALUES[option])
  }

  /** By the name of the row it was in. */
  const ROWS: Record<string, (option: string) => void> = {
    'card: Mode': reach,
    'card: Rooms': reach,
    'card: Style'(option) {
      press(option)
      expect(ui().roofStyle).toBe(option.toLowerCase())
    },
    'card: Points'(option) {
      open(house('flat'))
      edited({ smooth: option === 'Smooth' ? undefined : [true, true, true, true] })
      edited({ smooth: option === 'Smooth' ? [true, true, true, true] : undefined })
      expect(ui().roofDrawSmooth).toBe(option === 'Smooth')
    },
    'card: Overhang': taken({ overhangs: [0.7, 0.7, 0.7, 0.7] }, { overhangs: [0.7, 0.7, 0.7] }),
    'card: Above walls': taken({ baseOffset: 0.4 }, { baseOffset: 0.4 }),
    'card: Thickness': taken({ slabThickness: 0.35 }, { slabThickness: 0.35 }),
    'card: Pitch': taken({ pitchDeg: 48 }, { pitchDeg: 48 }),
    'card: Pitch A': taken({ pitchDeg: 48 }, { pitchDeg: 48 }),
    'card: Pitch B': taken({ pitchDegB: 22 }, { pitchDegB: 22 }),
    card(option) {
      const key = ({ Done: 'Enter', Back: 'Backspace', Cancel: 'Escape', Turn: 'R' } as const)[option as 'Done']
      const heard = vi.fn(() => true)
      const off = subscribeToolKey(key, heard)
      useRoofDraft.setState({ nodes: [at(0, 0)] })
      press(option)
      off()
      useRoofDraft.setState({ nodes: [] })
      expect(heard).toHaveBeenCalledOnce()
    },
  }

  beforeEach(() => {
    const { roofStyle, roofPitchDeg, roofPitchDegB, roofSettings, roofDrawSmooth } = useUI.getInitialState()
    useUI.setState({ roofStyle, roofPitchDeg, roofPitchDegB, roofSettings, roofDrawSmooth })
    open(house('gable'))
    takePart('roof')
  })

  it.each(Object.entries(list).flatMap(([row, options]) => options.map((option) => [row, option] as const)))('%s, %s', (row, option) => ROWS[row](option))

  it('a picture is grey where the corners that are set can carry no roof of it, and says why', () => {
    const grey = () => [...markup(<Strip />).matchAll(/data-look="([^"]+)"[^>]*aria-disabled="true"/g)].map(([, look]) => look)
    expect(grey()).toEqual([])
    choose('corners')
    expect([grey(), markup(<Strip />)]).toEqual([['cone'], expect.stringContaining('A cone needs a round room')])
    useRoofDraft.setState({ nodes: [at(0, 0), at(4, 0), at(4, 4), at(2, 6), at(0, 4)] })
    expect(grey().sort()).toEqual(['butterfly', 'cone', 'gable', 'shed'])
    expect(markup(<Strip />)).toContain('need 4 points in a rectangle')
    useRoofDraft.setState({ nodes: [] })
  })

  it('Turn stands there for a ridge, and for no other', () => {
    const turns = () => names(markup(<Strip />)).includes('Turn')
    expect(ROOF_PICTURES.filter(({ look }) => (pickRoof(look), turns())).map(({ look }) => look).sort()).toEqual(['butterfly', 'gable'])
  })
})
