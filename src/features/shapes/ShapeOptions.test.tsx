// The shape tool's card: the "Makes" chips show what the next click makes, a preset's own mode included (SPEC v19 rule 3).
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { ShapeMode } from '../../core/types'
import type { WallHit } from '../walls/wallMath'
import { ShapeOptions } from './ShapeOptions'
import { useShapeTool } from './shapeToolStore'
import { wallPresetShape, type ShapePreset } from './wallSnap'

/** A server render reads each store's first state, so the current one is poured into it (as ShapeCard.test does). */
function html(): string {
  const first = useShapeTool.getInitialState() as object
  const saved = { ...first }
  Object.assign(first, useShapeTool.getState())
  const markup = renderToStaticMarkup(<ShapeOptions />)
  Object.assign(first, saved)
  return markup
}
/** The labels of the pressed chips in the card's "Makes" group. */
function makes(): string[] {
  const group = /<legend>Makes<\/legend>([\s\S]*?)<\/fieldset>/.exec(html())![1]
  return [...group.matchAll(/aria-pressed="true"[^>]*>([^<]*)</g)].map(([, label]) => label)
}

/** What a preset really places on a wall: its shape's mode. */
function presetMakes(preset: ShapePreset): ShapeMode {
  const doc = emptyDoc()
  doc.walls.w = { id: 'w', levelId: 'ground', a: { x: -3, z: 0 }, b: { x: 3, z: 0 }, bulge: 0, finish: { left: { kind: 'plaster', color: 'chalk' }, right: { kind: 'plaster', color: 'chalk' } } } as never
  const hit = { wallId: 'w', along: 3, y: 1.3, side: 'left', point: { x: 0, z: 0 } } as WallHit
  return wallPresetShape(doc, hit, 'p', preset)!.mode
}
const LABEL: Record<ShapeMode, string> = { solid: 'Solid', cut: 'Cut' }

afterEach(() => useShapeTool.setState({ kind: 'box', mode: 'solid', preset: null }))

describe('the shape tool’s Makes chips', () => {
  it('show Cut, not Solid, while the Niche is armed', () => {
    useShapeTool.setState({ mode: 'solid', preset: 'niche' })
    expect(makes()).toEqual(['Cut'])
  })

  it('always show what the armed preset makes, whatever the tool’s own mode', () => {
    for (const mode of ['solid', 'cut'] as const)
      for (const preset of ['niche', 'shelf'] as const) {
        useShapeTool.setState({ mode, preset })
        expect(makes()).toEqual([LABEL[presetMakes(preset)]])
      }
  })

  it('show the tool’s own mode with no preset armed', () => {
    useShapeTool.setState({ mode: 'cut', preset: null })
    expect(makes()).toEqual(['Cut'])
    useShapeTool.setState({ mode: 'solid' })
    expect(makes()).toEqual(['Solid'])
  })

  it('picking one leaves the preset for the kind, which then makes that', () => {
    useShapeTool.setState({ mode: 'solid', preset: 'niche' })
    useShapeTool.getState().setMode('solid')
    expect(useShapeTool.getState()).toMatchObject({ preset: null, mode: 'solid' })
    expect(makes()).toEqual(['Solid'])
  })
})
