// Copy and duplicate never take a locked or hidden opening or attached shape (SPEC v14 rule 14); a move still carries them.
import { beforeEach, describe, expect, it } from 'vitest'
import { addOpening, docWith } from '../features/walls/testDocs'
import { copyText, duplicate, parseClip } from './clipboard'
import { movingClip, usePlacing } from './groupActions'
import { useHouse } from './store'
import type { FreeShape, HouseDoc } from './types'
import { useUI } from './ui'

const shape = (): FreeShape => ({
  id: 'sh',
  levelId: 'ground',
  kind: 'box',
  mode: 'solid',
  at: { x: 1, z: 0 },
  lift: 1,
  size: { x: 0.5, y: 0.5, z: 0.5 },
  rotation: { yaw: 0, pitch: 0, roll: 0 },
  finish: { kind: 'plaster', color: 'chalk' },
  attach: { wallId: 'w', offset: 1, side: 'left' },
})

/** A wall w with a window (win) and a shape attached to it (sh). */
function house(window: Partial<Record<'locked' | 'hidden', true>>, attached: Partial<Record<'locked' | 'hidden', true>>): HouseDoc {
  const doc = addOpening(docWith({ w: [0, 0, 4, 0] }), 'win', 'w', 2)
  doc.shapes.sh = { ...shape(), ...attached }
  doc.openings.win = { ...doc.openings.win, ...window }
  return doc
}

/** The clip a copy text holds: its openings and attached shapes, by id. */
function copied(text: string) {
  const { clip } = parseClip(text) as unknown as { clip: { walls: { id: string }[]; openings: { id: string }[]; attached?: { id: string }[] } }
  return { walls: clip.walls.map((w) => w.id), openings: clip.openings.map((o) => o.id), attached: (clip.attached ?? []).map((s) => s.id) }
}

beforeEach(() => {
  useUI.setState({ tool: 'select', editing: false, selection: null, selected: [], toasts: [], activeLevelId: 'ground' })
})

describe('copy leaves out what is locked or hidden', () => {
  it('a locked window is not copied with its wall; the wall and the shape are', () => {
    useHouse.getState().load(house({ locked: true }, {}))
    const text = copyText(useHouse.getState().doc, [{ kind: 'wall', id: 'w' }])!.text
    expect(copied(text)).toEqual({ walls: ['w'], openings: [], attached: ['sh'] })
  })

  it('a hidden window is not copied either', () => {
    useHouse.getState().load(house({ hidden: true }, {}))
    const text = copyText(useHouse.getState().doc, [{ kind: 'wall', id: 'w' }])!.text
    expect(copied(text).openings).toEqual([])
  })

  it('a locked attached shape is not copied', () => {
    useHouse.getState().load(house({}, { locked: true }))
    const text = copyText(useHouse.getState().doc, [{ kind: 'wall', id: 'w' }])!.text
    expect(copied(text)).toEqual({ walls: ['w'], openings: ['win'], attached: [] })
  })

  it('duplicate places a copy without the locked window', () => {
    useHouse.getState().load(house({ locked: true }, {}))
    useUI.getState().setSelected([{ kind: 'wall', id: 'w' }])
    duplicate()
    const placing = usePlacing.getState().placing
    expect(placing).not.toBeNull()
    expect(placing!.clip.openings).toEqual([])
  })

  it('a move of that wall keeps the locked window on it', () => {
    useHouse.getState().load(house({ locked: true }, {}))
    const clip = movingClip(useHouse.getState().doc, [{ kind: 'wall', id: 'w' }])
    expect(clip.openings.map((o) => o.id)).toEqual(['win'])
  })
})
