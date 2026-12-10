// The selected wall's card: "Make smooth" (SPEC v11 rule 7).
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it } from 'vitest'
import { useHouse } from '../../core/store'
import { useUI } from '../../core/ui'
import { makeSmooth } from './drawing'
import { SelectedWallOptions } from './WallOptions'
import { docWith } from './testDocs'

/** A server render reads each store's first state, so the current one is poured into it for the render (as cardRow.test does). */
function html(): string {
  const restore = [useUI, useHouse].map((store) => {
    const first = store.getInitialState() as object
    const saved = { ...first }
    Object.assign(first, store.getState())
    return () => Object.assign(first, saved)
  })
  const markup = renderToStaticMarkup(<SelectedWallOptions />)
  restore.forEach((undo) => undo())
  return markup
}

/** The "Make smooth" button, as its markup. */
const smoothButton = (markup: string) => markup.match(/<button[^>]*>Make smooth<\/button>/)?.[0]

// The corner from smooth.test.ts: the curve wall, already bowed to -0.25, between two straight walls.
const corner = () => {
  const doc = docWith({ up: [-3, 3, -3, 5], top: [-2, 6, 2, 6], curve: [-3, 5, -2, 6] })
  doc.walls.curve = { ...doc.walls.curve, bulge: -0.25 }
  return doc
}

function select(doc = corner()) {
  useHouse.getState().load(doc)
  useUI.getState().setSelection({ kind: 'wall', id: 'curve' })
}

beforeEach(() => {
  useUI.setState({ tool: 'select', editing: true, viewing: null, selection: null, selected: [] })
})

describe('Make smooth on the wall card', () => {
  it('is there in edit mode only', () => {
    select()
    expect(smoothButton(html())).toBeDefined()
    useUI.getState().setEditing(false)
    expect(html()).not.toContain('Make smooth')
  })

  it('is enabled for a wall with a neighbour to follow', () => {
    select()
    expect(smoothButton(html())).not.toContain('disabled')
  })

  it('is disabled for a free-standing wall', () => {
    select(docWith({ curve: [-3, 5, -2, 6] }))
    expect(smoothButton(html())).toContain('disabled=""')
  })

  it('is disabled once the wall is smooth already', () => {
    const doc = corner()
    doc.walls.curve = { ...doc.walls.curve, bulge: -0.2929 }
    select(doc)
    expect(smoothButton(html())).toContain('disabled=""')
  })
})

describe('makeSmooth', () => {
  it('bends the wall to its smooth bend as one undo step', () => {
    select()
    makeSmooth('curve')
    expect(useHouse.getState().doc.walls.curve.bulge).toBeCloseTo(-0.2929, 4)
    expect(useHouse.getState().canUndo).toBe(true)
    useHouse.getState().undo()
    expect(useHouse.getState().doc.walls.curve.bulge).toBe(-0.25)
    expect(useHouse.getState().canUndo).toBe(false)
  })

  it('changes nothing for a wall with nothing to follow', () => {
    select(docWith({ curve: [-3, 5, -2, 6] }))
    makeSmooth('curve')
    expect(useHouse.getState().canUndo).toBe(false)
    expect(useHouse.getState().doc.walls.curve.bulge).toBe(0)
  })
})
