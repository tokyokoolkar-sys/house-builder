// v42 phase 4 (SPEC v42 P3): a wall's ends and top are painted as parts of their own, by the brush and from the wall's
// card; unpainted they show the outside face's finish whole (texture and all), as they are drawn, and "Same as outside"
// clears their paint.
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { resetWallSkin, setPartColor } from '../../core/finishEdit'
import { useHouse } from '../../core/store'
import type { HouseDoc, WallFinish } from '../../core/types'
import { SkinHeader } from '../bar/WallMore'
import { paintStroke, partLabel, pickedUp, targetAt, type Brush } from '../paint/brush'
import { docWith } from './testDocs'
import { wallSkinOf } from './wallSkinPart'

const BRICK: WallFinish = { kind: 'brick', color: '#9a5a44', texture: { id: 'red_brick_03', scale: 1, turn: 0 } }
const SAGE: WallFinish = { kind: 'plaster', color: 'sage' }

/** A 4 x 3 m room; wall s runs from x 4 to 0, so its outside is its right (side B), which is brick. */
function house(): HouseDoc {
  const doc = docWith({ s: [4, 0, 0, 0], e: [4, 0, 4, 3], n: [4, 3, 0, 3], w: [0, 3, 0, 0] })
  doc.walls.s.finish = { left: SAGE, right: BRICK }
  return doc
}
const doc = () => useHouse.getState().doc
const target = (part: 'ends' | 'top', id = 's') => targetAt(doc(), { selection: { kind: 'wall', id } }, part, { x: 0, z: 0 })!
const ochre: Brush = { family: 'wall', kind: 'plaster', color: 'ochre', colourOnly: false }

beforeEach(() => useHouse.getState().load(house()))

describe('the brush on a wall’s ends and top (SPEC v42 P3)', () => {
  it('names them, and while unpainted reads the outside face’s finish, texture and all', () => {
    expect(partLabel(doc(), target('ends'))).toBe('Wall · Ends')
    expect(partLabel(doc(), target('top'))).toBe('Wall · Top')
    expect(target('ends').finish.read(doc())).toBe(doc().walls.s.finish.right)
    expect(pickedUp(doc(), target('top'))).toMatchObject({ kind: 'brick', texture: { id: 'red_brick_03' } })
  })

  it('a stroke paints only that part, one undo step; the sides stay as they were', () => {
    expect(paintStroke([target('ends')], ochre)).toBe('painted')
    expect(doc().walls.s.ends).toEqual({ kind: 'plaster', color: 'ochre' })
    expect(doc().walls.s).not.toHaveProperty('top')
    expect(doc().walls.s.finish).toEqual({ left: SAGE, right: BRICK })
    paintStroke([target('top')], ochre)
    expect(doc().walls.s.top).toEqual({ kind: 'plaster', color: 'ochre' })
    useHouse.getState().undo()
    expect(doc().walls.s).not.toHaveProperty('top')
  })

  it('a stroke of what an unpainted part already shows still stores it', () => {
    const plain: Brush = { family: 'wall', kind: 'plaster', color: 'sage', colourOnly: false }
    useHouse.getState().commit('Side B', (d) => void (d.walls.s.finish.right = SAGE))
    expect(paintStroke([target('ends')], plain)).toBe('painted')
    expect(doc().walls.s.ends).toEqual(SAGE)
  })
})

describe('the wall card’s Ends and Top (SPEC v42 P3)', () => {
  it('a colour picked for unpainted ends starts from the whole stand-in: the texture stays, tinted', () => {
    expect(setPartColor(wallSkinOf('s', 'ends'), 'ochre')).toBe(true)
    expect(doc().walls.s.ends).toEqual({ ...BRICK, color: 'ochre' })
  })

  it('"Same as outside" is lit while unpainted, and clears the paint in one step; nothing to clear, no step', () => {
    const lit = (html: string) => /<button[^>]*aria-pressed="true"[^>]*>Same as outside<\/button>/.test(html)
    expect(lit(renderToStaticMarkup(<SkinHeader walls={[doc().walls.s]} which="ends" />))).toBe(true)
    paintStroke([target('ends')], ochre)
    expect(lit(renderToStaticMarkup(<SkinHeader walls={[doc().walls.s]} which="ends" />))).toBe(false)
    const steps = useHouse.getState().past.length
    expect(resetWallSkin('s', 'ends')).toBe(true)
    expect(doc().walls.s).not.toHaveProperty('ends')
    expect(useHouse.getState().past.length).toBe(steps + 1)
    expect(resetWallSkin('s', 'ends')).toBe(false)
    expect(useHouse.getState().past.length).toBe(steps + 1)
  })
})
