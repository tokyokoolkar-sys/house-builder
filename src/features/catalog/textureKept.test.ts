// v40 (SPEC v40 rule 2): a finish copied or moved keeps its texture; the paint brush, which sets kind and colour, drops it.
import { beforeEach, describe, expect, it } from 'vitest'
import { copyText, parseClip } from '../../core/clipboard'
import { mirrorGroup } from '../../core/groupActions'
import { useHouse } from '../../core/store'
import type { CatalogTexture, HouseDoc } from '../../core/types'
import { useUI } from '../../core/ui'
import { painted, type Brush } from '../paint/brush'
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

  it('not through the paint brush, in kind or in colour only', () => {
    const current = house().walls.n.finish.left
    for (const colourOnly of [false, true]) {
      const brush: Brush = { family: 'wall', kind: 'plaster', color: 'sage', colourOnly }
      expect(painted(brush, current, ['brick', 'plaster'])).not.toHaveProperty('texture')
    }
  })
})
