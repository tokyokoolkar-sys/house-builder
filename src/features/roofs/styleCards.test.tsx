// The roof tool's and the roof card's styles (SPEC v15 rules 13, 16).
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { useHouse } from '../../core/store'
import type { RoofShape } from '../../core/types'
import { useUI } from '../../core/ui'
import { RoofOptions } from './RoofOptions'
import { SelectedRoofOptions } from './SelectedRoofOptions'

/** A server render reads each store's first state, so the current one is poured into it (as WallOptions.test does). */
function html(card: () => React.ReactNode): string {
  const restore = [useUI, useHouse].map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const Card = card
  const markup = renderToStaticMarkup(<Card />)
  restore.forEach((undo) => undo())
  return markup
}

const rectangle = [
  { x: 0, z: 0 },
  { x: 4, z: 0 },
  { x: 4, z: 3 },
  { x: 0, z: 3 },
]

function select(patch: Partial<RoofShape>) {
  const doc = emptyDoc()
  doc.roofs.r = {
    id: 'r',
    levelId: 'ground',
    nodes: rectangle,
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
    ...patch,
  }
  useHouse.getState().load(doc)
  useUI.setState({ tool: 'select', selection: { kind: 'roof', id: 'r' } } as never)
}

/** The labels of the style buttons, in order, with whether each can be pressed. */
const styles = (markup: string) =>
  [...markup.matchAll(/<button([^>]*)><span class="roof-style"><svg[\s\S]*?<\/svg>([^<]+)<\/span><\/button>/g)].map(([, attributes, label]) => [label, !attributes.includes('disabled')])

beforeEach(() => useUI.setState({ editing: false } as never))

describe('the roof styles on offer', () => {
  it('lists hip, shed and butterfly on the roof card, each with its picture', () => {
    select({})
    expect(styles(html(SelectedRoofOptions))).toEqual([
      ['Flat', true],
      ['Gable', true],
      ['Hip', true],
      ['Mansard', true],
      ['Shed', true],
      ['Butterfly', true],
      ['Cone', false],
    ])
  })

  it('offers only flat, hip and mansard for an L', () => {
    select({ style: 'flat', nodes: [...rectangle.slice(0, 2), { x: 4, z: 1 }, { x: 2, z: 1 }, { x: 2, z: 3 }, { x: 0, z: 3 }], bulges: [0, 0, 0, 0, 0, 0], overhangs: [0.3, 0.3, 0.3, 0.3, 0.3, 0.3] })
    expect(styles(html(SelectedRoofOptions)).filter(([, can]) => can).map(([label]) => label)).toEqual(['Flat', 'Hip', 'Mansard'])
  })

  it('shows a shed its High side, edge by edge, and the roof tool every style', () => {
    select({ style: 'shed', highEdge: 2 })
    const card = html(SelectedRoofOptions)
    expect(card).toContain('High side')
    expect(card).toMatch(/aria-pressed="true"[^>]*>Edge 3</)
    select({})
    expect(html(SelectedRoofOptions)).not.toContain('High side')
    useUI.setState({ tool: 'roof' } as never)
    expect(styles(html(RoofOptions)).map(([label]) => label)).toEqual(['Flat', 'Gable', 'Hip', 'Mansard', 'Shed', 'Butterfly', 'Cone'])
  })
})
