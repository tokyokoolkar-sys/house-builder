// v41 (SPEC v41): the brush paints a Poly Haven texture. Loaded from the panel it holds the texture, its scale and turn,
// and its colour (the list's mean) apart from the brush's own kind and colour; a stroke gives every part it passes the
// texture in that colour, each part keeping its kind, in one commit. Screens and patterns draw no texture and are left
// alone; a stroke bringing a 17th id is refused whole. Alt-click picks a part's texture up, or clears the brush's.
import { beforeEach, describe, expect, it } from 'vitest'
import type { FinishPart } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { CAP_TOAST, CATALOG_CAP, meanHex, textureIds } from '../catalog/catalogRules'
import { newFacade } from '../facade/facadeEdit'
import { screenFacade } from '../railings/screen/screenFace'
import { docWith } from '../walls/testDocs'
import { paintStroke, partLabel, pickedUp, takesTexture, targetAt, type Brush, type Target } from './brush'
import { loadBrushTexture, removeBrushTexture, setBrushTextureScale, turnBrushTexture, useBrush } from './brushStore'
import { addToStroke, endStroke, pickUp } from './stroke'

const BRICK_MEAN = [0.2, 0.05, 0.03] as const
const brickColour = meanHex(BRICK_MEAN)
/** a brush holding red_brick at scale 2, a quarter turn, over a plain sage plaster brush */
const textured: Brush = {
  family: 'wall',
  kind: 'plaster',
  color: 'sage',
  colourOnly: false,
  texture: { id: 'red_brick', scale: 2, turn: 1, color: brickColour },
}
const plain: Brush = { family: 'wall', kind: 'plaster', color: 'sage', colourOnly: false }

/** A 4 x 4 m room of walls n, e, s, w; wall n has a pattern layer on side A and a screen layer on side B. */
function house(): HouseDoc {
  const doc = docWith({ n: [-2, -2, 2, -2], e: [2, -2, 2, 2], s: [2, 2, -2, 2], w: [-2, 2, -2, -2] })
  doc.walls.n.facade = { left: screenFacade(), right: { ...newFacade('screen'), finish: { kind: 'painted', color: 'chalk' } } }
  return doc
}

const doc = () => useHouse.getState().doc
const wall = (id: string, part: 'sideA' | 'sideB' | 'facadeA' | 'facadeB', from = doc()) =>
  targetAt(from, { selection: { kind: 'wall', id } }, part, { x: 0, z: 0 })!
const room = (part: 'floor' | 'ceiling', x: number) => targetAt(doc(), { room: { levelId: 'ground' } }, part, { x, z: 0 })!
const past = () => useHouse.getState().past.map((entry) => entry.label)

beforeEach(() => {
  useHouse.getState().load(house())
  useBrush.setState({ ...plain, texture: undefined, stroke: [] })
  useUI.setState({ toasts: [] })
})

describe('a stroke with a texture on the brush', () => {
  it('gives every part the texture at its scale and turn in its colour, each part keeping its kind, in one commit', () => {
    expect(paintStroke([wall('e', 'sideA'), wall('s', 'sideB'), room('floor', 0), room('ceiling', 0)], textured)).toBe('painted')
    expect(past()).toEqual(['Paint 4 parts'])
    const after = doc()
    const brick = { id: 'red_brick', scale: 2, turn: 1 }
    expect(after.walls.e.finish.left).toEqual({ kind: 'plaster', color: brickColour, texture: brick })
    expect(after.walls.s.finish.right).toEqual({ kind: 'plaster', color: brickColour, texture: brick })
    const rooms = Object.values(after.rooms)
    expect(rooms).toHaveLength(1)
    expect(rooms[0].floor).toEqual({ kind: 'oak', color: brickColour, texture: brick })
    expect(rooms[0].ceiling.texture).toEqual(brick)
  })

  it('keeps each kind with Colour only on too', () => {
    paintStroke([wall('e', 'sideA')], { ...textured, kind: 'brick', colourOnly: true })
    expect(doc().walls.e.finish.left.kind).toBe('plaster')
  })

  it("adds neither the texture's colour nor the brush's own to the recent colours", () => {
    paintStroke([wall('e', 'sideA')], { ...textured, color: '#123456', texture: { ...textured.texture!, color: '#5a1f12' } })
    expect(doc().customColors).toEqual([])
  })

  it('makes no commit when every part already wears it; another scale or turn is a change', () => {
    paintStroke([wall('e', 'sideA')], textured)
    expect(paintStroke([wall('e', 'sideA')], textured)).toBe('unchanged')
    expect(past()).toEqual(['Paint 1 part'])
    paintStroke([wall('e', 'sideA')], { ...textured, texture: { ...textured.texture!, scale: 3 } })
    expect(doc().walls.e.finish.left.texture?.scale).toBe(3)
    expect(past()).toHaveLength(2)
  })

  it('leaves a facade pattern and a facade screen as they are', () => {
    const before = structuredClone(doc())
    expect(paintStroke([wall('n', 'facadeA'), wall('n', 'facadeB')], textured)).toBe('unchanged')
    expect(doc()).toEqual(before)
    expect(past()).toEqual([])
    paintStroke([wall('n', 'facadeA'), wall('e', 'sideA'), wall('n', 'facadeB')], textured)
    expect(past()).toEqual(['Paint 1 part'])
    expect(doc().walls.n.facade).toEqual(before.walls.n.facade)
    expect(textureIds(doc())).toEqual(['red_brick'])
  })

  it('knows which parts take a texture', () => {
    expect(takesTexture(wall('n', 'facadeA'))).toBe(false)
    expect(takesTexture(wall('n', 'facadeB'))).toBe(false)
    expect(takesTexture(wall('n', 'sideA'))).toBe(true)
    const boards = house()
    boards.walls.n.facade = { left: { ...newFacade('boards'), finish: { kind: 'painted', color: 'chalk' } } }
    expect(takesTexture(wall('n', 'facadeA', boards))).toBe(true)
  })

  it('says by the pointer when a part takes no texture', () => {
    expect(partLabel(doc(), wall('n', 'facadeB'), textured)).toBe('Pattern · Side B · no texture')
    expect(partLabel(doc(), wall('n', 'facadeA'), textured)).toBe('Pattern · Side A · no texture')
    expect(partLabel(doc(), wall('e', 'sideA'), textured)).toBe('Wall · Side A')
    expect(partLabel(doc(), wall('n', 'facadeB'), plain)).toBe('Pattern · Side B')
  })
})

describe('a drag over a part that takes no texture (review)', () => {
  it('names it by the pointer while it passes, though the stroke leaves it out', () => {
    useBrush.setState({ ...textured })
    addToStroke(wall('e', 'sideA'))
    addToStroke(wall('n', 'facadeB'))
    const { stroke, skipping } = useBrush.getState()
    expect(stroke.map((one) => one.key)).toEqual([wall('e', 'sideA').key])
    expect(skipping && partLabel(doc(), skipping, textured)).toBe('Pattern · Side B · no texture')
    addToStroke(wall('s', 'sideA'))
    expect(useBrush.getState().skipping).toBeNull()
    addToStroke(wall('n', 'facadeB'))
    endStroke()
    expect(useBrush.getState().skipping).toBeNull()
  })

  it('names it from the first sample too, and forgets it when the stroke is given up', async () => {
    useBrush.setState({ ...textured })
    addToStroke(wall('n', 'facadeA'))
    expect(useBrush.getState().skipping?.key).toBe(wall('n', 'facadeA').key)
    const { dropStroke } = await import('./stroke')
    dropStroke()
    expect(useBrush.getState().skipping).toBeNull()
  })
})

describe('a brush without a texture', () => {
  it('still paints kind and colour, taking a texture off as before', () => {
    paintStroke([wall('e', 'sideA')], textured)
    paintStroke([wall('e', 'sideA')], { ...plain, kind: 'brick' })
    expect(doc().walls.e.finish.left).toEqual({ kind: 'brick', color: 'sage' })
  })
})

describe('the cap on a stroke', () => {
  /** walls t00..t15, each wearing its own texture on side A */
  function full(): HouseDoc {
    const walls: Record<string, [number, number, number, number]> = {}
    for (let i = 0; i < CATALOG_CAP; i++) walls[`t${String(i).padStart(2, '0')}`] = [i, 0, i, 1]
    const out = docWith(walls)
    for (const [id, w] of Object.entries(out.walls)) w.finish.left = { kind: 'plaster', color: '#808080', texture: { id, scale: 1, turn: 0 } }
    return out
  }
  const side = (id: string, part: 'sideA' | 'sideB') => targetAt(doc(), { selection: { kind: 'wall', id } }, part, { x: 0, z: 0 })!

  beforeEach(() => useHouse.getState().load(full()))

  it('refuses a stroke that would bring a 17th id: nothing is committed', () => {
    const before = structuredClone(doc())
    expect(paintStroke([side('t00', 'sideB'), side('t01', 'sideB')], textured)).toBe('full')
    expect(doc()).toEqual(before)
    expect(past()).toEqual([])
  })

  it('allows an id the house already uses', () => {
    paintStroke([side('t00', 'sideB')], { ...textured, texture: { ...textured.texture!, id: 't05' } })
    expect(doc().walls.t00.finish.right.texture?.id).toBe('t05')
  })

  it('allows a stroke over the only use of another id', () => {
    expect(paintStroke([side('t00', 'sideA')], textured)).toBe('painted')
    expect(textureIds(doc())).toHaveLength(CATALOG_CAP)
    expect(textureIds(doc())).toContain('red_brick')
  })

  it('says why when a stroke ends refused', () => {
    useBrush.setState({ ...textured })
    addToStroke(side('t00', 'sideB'))
    endStroke()
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual([CAP_TOAST])
    expect(past()).toEqual([])
  })
})

describe('picking up (Alt-click)', () => {
  it("loads a textured part's kind, colour and texture", () => {
    paintStroke([wall('e', 'sideA')], textured)
    pickUp(wall('e', 'sideA'))
    expect(useBrush.getState()).toMatchObject({
      family: 'wall',
      kind: 'plaster',
      color: brickColour,
      texture: { id: 'red_brick', scale: 2, turn: 1, color: brickColour },
    })
  })

  it('takes the texture off the brush from a part without one', () => {
    useBrush.setState({ ...textured })
    pickUp(wall('s', 'sideA'))
    expect(useBrush.getState().texture).toBeUndefined()
    expect(useBrush.getState()).toMatchObject({ kind: 'plaster', color: 'chalk' })
  })

  it("takes it off from a pattern too, which gives only its colour", () => {
    useBrush.setState({ ...textured })
    pickUp(wall('n', 'facadeA'))
    expect(useBrush.getState().texture).toBeUndefined()
    expect(useBrush.getState().kind).toBe('plaster')
  })

  it('gives a facade screen untextured even when its saved finish holds one, as its card shows it (review)', () => {
    const loaded = house()
    loaded.walls.n.facade!.right!.finish = { kind: 'painted', color: '#5a1f12', texture: { id: 'red_brick', scale: 1, turn: 0 } }
    expect(pickedUp(loaded, wall('n', 'facadeB', loaded))).toEqual({ family: 'trim', kind: 'painted', color: '#5a1f12', texture: undefined })
  })

  it("gives an unset part's stand-in untextured, as its card shows it", () => {
    const standIn: FinishPart = {
      title: 'Slab edge',
      family: 'wall',
      kinds: ['plaster'],
      read: () => ({ kind: 'plaster', color: '#5a1f12', texture: { id: 'red_brick', scale: 1, turn: 0 } }),
      write: () => {},
      unset: () => true,
    }
    const target: Target = { key: 'room:ground/r:slabEdge', part: 'slabEdge', selection: { kind: 'room', id: 'r', levelId: 'ground', at: { x: 0, z: 0 } }, finish: standIn }
    expect(pickedUp(doc(), target)).toEqual({ family: 'wall', kind: 'plaster', color: '#5a1f12', texture: undefined })
  })
})

describe("the brush's own texture", () => {
  it('loads from the panel at scale 1 and no turn, in the mean colour, the brush keeping its kind and colour', () => {
    loadBrushTexture('red_brick', BRICK_MEAN)
    expect(useBrush.getState()).toMatchObject({ kind: 'plaster', color: 'sage', texture: { id: 'red_brick', scale: 1, turn: 0, color: brickColour } })
  })

  it('scales within 0.1..10 at two decimals and turns a quarter at a time', () => {
    loadBrushTexture('red_brick', BRICK_MEAN)
    setBrushTextureScale(2.345)
    expect(useBrush.getState().texture?.scale).toBe(2.35)
    setBrushTextureScale(40)
    expect(useBrush.getState().texture?.scale).toBe(10)
    setBrushTextureScale(Number.NaN)
    expect(useBrush.getState().texture?.scale).toBe(10)
    for (const turn of [1, 2, 3, 0]) {
      turnBrushTexture()
      expect(useBrush.getState().texture?.turn).toBe(turn)
    }
  })

  it('comes off with Remove, giving the brush back its kind and colour', () => {
    loadBrushTexture('red_brick', BRICK_MEAN)
    removeBrushTexture()
    expect(useBrush.getState().texture).toBeUndefined()
    expect(useBrush.getState()).toMatchObject({ kind: 'plaster', color: 'sage' })
  })

  it('does nothing to scale, turn or remove without one', () => {
    setBrushTextureScale(2)
    turnBrushTexture()
    removeBrushTexture()
    expect(useBrush.getState().texture).toBeUndefined()
  })
})
