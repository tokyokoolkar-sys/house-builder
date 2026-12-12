// v18: the walker meets each piece as its body, unless it is no higher than a step, and never stands on one (SPEC v18 rule 11).
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import type { FurnitureKind, HouseDoc } from '../../core/types'
import { newFurniture } from '../../features/furniture/furnitureKinds'
import { standAt, walkStep, walkWorld, type WalkInput, type WalkState } from './walker'

const still: WalkInput = { forward: false, back: false, left: false, right: false, run: false, look: { dx: 0, dy: 0 } }

function withPiece(kind: FurnitureKind, height?: number): HouseDoc {
  const doc = emptyDoc()
  const piece = { ...newFurniture(kind, { x: 0, z: 0 }, 'ground'), id: 'p' }
  if (height !== undefined) piece.height = height
  doc.furniture.p = piece
  return doc
}

/** Walks from z 3 towards -z (yaw 0) for three seconds. */
function walkThrough(doc: HouseDoc): WalkState {
  const world = walkWorld(doc)
  let s: WalkState = { ...standAt(world, { x: 0, z: 3 })!, yaw: 0 }
  for (let i = 0; i < 180; i++) s = walkStep(world, s, { ...still, forward: true }, 1 / 60)
  return s
}

describe('furniture in the walk', () => {
  it('stops the walker at a bed', () => {
    const s = walkThrough(withPiece('bed-double'))
    // the bed runs from z -1 to 1: the walker stays in front of it, on the ground
    expect(s.position.z).toBeGreaterThan(1)
    expect(s.position.y).toBeCloseTo(0, 6)
  })

  it('lets the walker over a piece no higher than a step, without standing on it', () => {
    const s = walkThrough(withPiece('coffee-table', 0.05))
    expect(s.position.z).toBeLessThan(-1)
    expect(s.position.y).toBeCloseTo(0, 6)
  })

  it('leaves a hidden piece out', () => {
    const doc = withPiece('bed-double')
    doc.furniture.p.hidden = true
    expect(walkThrough(doc).position.z).toBeLessThan(-1)
  })
})
