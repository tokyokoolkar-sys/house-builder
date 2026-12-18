// v40 (SPEC v40 rule 2): a finish copied or moved keeps its texture; the paint brush, which sets kind and colour, drops it.
import { beforeEach, describe, expect, it } from 'vitest'
import { copyText, parseClip } from '../../core/clipboard'
import { mirrorGroup } from '../../core/groupActions'
import { useHouse } from '../../core/store'
import type { CatalogTexture, HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { painted, paintStroke, targetAt, type Brush } from '../paint/brush'
import { expandRepeats } from '../repeat/expand'
import { docWith } from '../walls/testDocs'

const BRICK: CatalogTexture = { id: 'red_brick', scale: 2, turn: 1 }

function house(): HouseDoc {
  const doc = docWith({ n: [-2, -2, 2, -2] })
  doc.walls.n.finish.left = { kind: 'brick', color: '#a85d42', texture: BRICK }
  return doc
}

beforeEach(() => {
  useHouse.getState().load(house())
  useUI.setState({ selection: { kind: 'wall', id: 'n' }, selected: [{ kind: 'wall', id: 'n' }] })
})

describe('a texture goes with its finish', () => {
  it('through the clipboard', () => {
    const copy = copyText(house(), [{ kind: 'wall', id: 'n' }])
    const parsed = parseClip(copy!.text)
    expect(parsed && 'clip' in parsed && parsed.clip.walls[0].finish.left.texture).toEqual(BRICK)
  })

  it('through a mirror (the sides swap, each keeping its finish)', () => {
    expect(mirrorGroup('x')).toBe(true)
    const walls = Object.values(useHouse.getState().doc.walls)
    expect(walls).toHaveLength(1)
    const { left, right } = walls[0].finish
    expect([left.texture, right.texture].filter(Boolean)).toEqual([BRICK])
  })

  it('through a repeat: every copy wears it', () => {
    const doc = house()
    doc.repeats.r = { id: 'r', members: [{ kind: 'wall', id: 'n' }], along: { x: 0, y: 0, z: 5 }, count: 3 }
    const copies = Object.values(expandRepeats(doc).walls)
    expect(copies).toHaveLength(3)
    for (const wall of copies) expect(wall.finish.left.texture).toEqual(BRICK)
  })

  it('not through the paint brush, in kind or in colour only', () => {
    const current = house().walls.n.finish.left
    for (const colourOnly of [false, true]) {
      const brush: Brush = { family: 'wall', kind: 'plaster', color: 'sage', colourOnly }
      expect(painted(brush, current, ['brick', 'plaster'])).not.toHaveProperty('texture')
    }
  })

  it('a stroke of the part’s own kind and colour takes the texture off, in one commit', () => {
    const doc = useHouse.getState().doc
    const target = targetAt(doc, { selection: { kind: 'wall', id: 'n' } }, 'sideA', { x: 0, z: 0 })!
    paintStroke([target], { family: 'wall', kind: 'brick', color: '#a85d42', colourOnly: false })
    expect(useHouse.getState().doc.walls.n.finish.left).toEqual({ kind: 'brick', color: '#a85d42' })
    expect(useHouse.getState().past.map((entry) => entry.label)).toEqual(['Paint 1 part'])
  })
})
