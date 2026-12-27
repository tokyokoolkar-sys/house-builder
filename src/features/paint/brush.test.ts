import { beforeEach, describe, expect, it } from 'vitest'
import { styledRailing, styledStair, styledVoid } from '../../core/stairStyles'
import { useHouse } from '../../core/store'
import type { HouseDoc } from '../../core/types'
import { docWith } from '../walls/testDocs'
import { paintStroke, painted, partLabel, targetAt, type Brush, type Target } from './brush'

const brick: Brush = { family: 'wall', kind: 'brick', color: 'sage', colourOnly: false }

/** A 4 x 4 m room of walls n, e, s, w on the ground; wall n has a lower band on side A. */
function house(): HouseDoc {
  const doc = docWith({ n: [-2, -2, 2, -2], e: [2, -2, 2, 2], s: [2, 2, -2, 2], w: [-2, 2, -2, -2] })
  doc.walls.n.band = { left: { height: 1, finish: { kind: 'plaster', color: 'chalk' } } }
  return doc
}

const wall = (doc: HouseDoc, id: string, part: 'sideA' | 'sideB' | 'bandA') =>
  targetAt(doc, { selection: { kind: 'wall', id } }, part, { x: 0, z: 0 })!
const room = (doc: HouseDoc, part: 'floor' | 'ceiling', x: number) =>
  targetAt(doc, { room: { levelId: 'ground' } }, part, { x, z: 0 })

beforeEach(() => useHouse.getState().load(house()))

describe('what the pointer is on', () => {
  it('maps side A to left, side B to right and band A to the left band', () => {
    const doc = house()
    doc.walls.n.finish = { left: { kind: 'plaster', color: 'ink' }, right: { kind: 'plaster', color: 'rose' } }
    expect(wall(doc, 'n', 'sideA').finish.read(doc)?.color).toBe('ink')
    expect(wall(doc, 'n', 'sideB').finish.read(doc)?.color).toBe('rose')
    expect(wall(doc, 'n', 'bandA').finish.read(doc)?.color).toBe('chalk')
  })

  it('is nothing for a face with no part, a gone object, or a point in no room', () => {
    const doc = house()
    expect(targetAt(doc, { selection: { kind: 'wall', id: 'n' } }, undefined, { x: 0, z: 0 })).toBeNull()
    expect(targetAt(doc, { selection: { kind: 'wall', id: 'gone' } }, 'sideA', { x: 0, z: 0 })).toBeNull()
    expect(room(doc, 'floor', 8)).toBeNull()
  })

  it('names parts as the spec does', () => {
    const doc = house()
    expect(partLabel(doc, wall(doc, 'n', 'sideB'))).toBe('Wall · Side B')
    expect(partLabel(doc, wall(doc, 'n', 'bandA'))).toBe('Wall · Lower band A')
    expect(partLabel(doc, room(doc, 'ceiling', 0)!)).toBe('Room · Ceiling')
  })
})

describe('a stair or railing in a finished style (v55 rule 15)', () => {
  const steel = { kind: 'metal', color: '#6e757d' } as const
  function doc(styled: boolean): HouseDoc {
    const doc = house()
    const style = styled ? 'glass' : undefined
    doc.stairs.s = styledStair({ id: 's', levelId: 'ground', at: { x: 0, z: 0 }, dir: 0, width: 1, finish: { kind: 'wood', color: '#be9060' } }, style)
    doc.voids.v = styledVoid({ id: 'v', levelId: 'ground', nodes: [], railing: true, railingFinish: steel }, style)
    doc.railings.r = styledRailing({ id: 'r', levelId: 'ground', nodes: [{ x: 0, z: 0 }, { x: 2, z: 0 }], kind: 'bars', height: 1, finish: steel }, style)
    return doc
  }
  const hit = (doc: HouseDoc, kind: 'stair' | 'void' | 'railing', part: 'body' | 'frame') => targetAt(doc, { selection: { kind, id: kind[0] } }, part, { x: 0, z: 0 })
  const label = (doc: HouseDoc, ...on: ['stair' | 'void' | 'railing', 'body' | 'frame']) => {
    const target = hit(doc, ...on)
    return target && partLabel(doc, target)
  }

  it('is painted by the part under the brush', () => {
    const styled = doc(true)
    expect([label(styled, 'stair', 'body'), label(styled, 'stair', 'frame')]).toEqual(['Stair · Steps and handrail', 'Stair · Frame'])
    for (const kind of ['void', 'railing'] as const) expect([label(styled, kind, 'body'), label(styled, kind, 'frame')]).toEqual(['Railing · Handrail', 'Railing · Frame'])
    expect(hit(styled, 'railing', 'frame')!.finish.read(styled)).toEqual(styled.railings.r.finish)
    expect(hit(styled, 'void', 'body')!.finish.read(styled)).toEqual(styled.voids.v.railingRail)
  })

  it('is named as Plain when it is a spiral, which is always drawn so', () => {
    const styled = doc(true)
    styled.stairs.s = { ...styled.stairs.s, kind: 'spiral' }
    expect(label(styled, 'stair', 'body')).toBe('Stair')
  })

  it('in Plain keeps its one part, and a railing of its own takes no paint', () => {
    const plain = doc(false)
    expect([label(plain, 'stair', 'body'), label(plain, 'stair', 'frame')]).toEqual(['Stair', null])
    expect([label(plain, 'void', 'body'), label(plain, 'void', 'frame')]).toEqual(['Railing', null])
    expect([label(plain, 'railing', 'body'), label(plain, 'railing', 'frame')]).toEqual([null, null])
  })
})

describe('a finish on a part', () => {
  const current = { kind: 'painted', color: 'chalk' } as const

  it('takes the kind when the part offers it, else the colour alone', () => {
    expect(painted({ ...brick, kind: 'wood' }, current, ['painted', 'wood'])).toEqual({ kind: 'wood', color: 'sage' })
    expect(painted(brick, current, ['painted', 'wood'])).toEqual({ kind: 'painted', color: 'sage' })
  })

  it('keeps the kind with Colour only on', () => {
    expect(painted({ ...brick, kind: 'wood', colourOnly: true }, current, ['painted', 'wood']).kind).toBe('painted')
  })
})

describe('a stroke', () => {
  const stroke = (targets: Target[], brush = brick) => paintStroke(targets, brush)
  const past = () => useHouse.getState().past.map((entry) => entry.label)

  it('is one commit naming how many distinct parts it painted', () => {
    const doc = useHouse.getState().doc
    stroke([wall(doc, 'n', 'sideA'), wall(doc, 'e', 'sideA'), wall(doc, 'n', 'sideA'), wall(doc, 's', 'sideB')])
    expect(past()).toEqual(['Paint 3 parts'])
    const { walls } = useHouse.getState().doc
    expect(walls.n.finish.left).toEqual({ kind: 'brick', color: 'sage' })
    expect(walls.s.finish.right).toEqual({ kind: 'brick', color: 'sage' })
    expect(walls.s.finish.left.color).toBe('chalk')
  })

  it('makes no commit when empty or when nothing would change', () => {
    stroke([])
    const doc = useHouse.getState().doc
    stroke([wall(doc, 'n', 'sideA')], { family: 'wall', kind: 'plaster', color: 'chalk', colourOnly: false })
    expect(past()).toEqual([])
  })

  it('pins one room finish at the hit point, however often the room is crossed', () => {
    const doc = useHouse.getState().doc
    stroke([room(doc, 'floor', 0.5)!, room(doc, 'floor', -0.5)!, room(doc, 'ceiling', -0.5)!])
    expect(past()).toEqual(['Paint 2 parts'])
    const rooms = Object.values(useHouse.getState().doc.rooms)
    expect(rooms).toHaveLength(1)
    expect(rooms[0].at).toEqual({ x: 0.5, z: 0 })
    // brick is no floor kind: the floor keeps oak and takes the colour; the ceiling takes both
    expect(rooms[0].floor).toEqual({ kind: 'oak', color: 'sage' })
    expect(rooms[0].ceiling).toEqual({ kind: 'brick', color: 'sage' })
  })

  it('says one part in the singular', () => {
    stroke([wall(useHouse.getState().doc, 'n', 'sideA')])
    expect(past()).toEqual(['Paint 1 part'])
  })

  it('remembers a custom colour in the same step', () => {
    const doc = useHouse.getState().doc
    stroke([wall(doc, 'n', 'sideA')], { ...brick, color: '#123456' })
    expect(useHouse.getState().doc.customColors).toEqual(['#123456'])
    expect(past()).toHaveLength(1)
  })
})
