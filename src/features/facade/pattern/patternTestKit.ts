// Hand-built cell parts, copies and patterns for this folder's tests.
import { defaultPattern } from '../../../core/facadePattern'
import type { CellPart, FacadePattern, FacadeRule } from '../../../core/types'
import type { Copy } from './placeCopies'

/** A 0.2 × 0.1 × 0.1 concrete box at the cell's centre, its back on the face, unless changed. */
export const part = (over: Partial<CellPart> = {}): CellPart => ({
  kind: 'box',
  x: 0,
  y: 0,
  z: 0.05,
  sx: 0.2,
  sy: 0.1,
  sz: 0.1,
  pitch: 0,
  yaw: 0,
  roll: 0,
  material: { kind: 'concrete', color: '#808080' },
  ...over,
})

/** A copy at the face's start, unchanged by rules, unless changed. */
export const copy = (over: Partial<Copy> = {}): Copy => ({ x: 0, y: 0, push: 0, turn: 0, tilt: 0, scale: 1, shade: 0, open: null, scaleX: 1, scaleY: 1, clipped: false, ...over })

/** A 0.25 × 0.25 cell, 0.1 deep, of one part, fixed size, no joints or offsets, unless changed. */
export const pattern = (over: Partial<FacadePattern> = {}): FacadePattern => ({
  ...defaultPattern(),
  cell: { w: 0.25, h: 0.25, d: 0.1, parts: [part()] },
  fit: 'fixed',
  rowOffset: 0,
  ...over,
})

/** A rule whose driver is a constant. */
export const constant = (property: FacadeRule['property'], value: number, min = 0, max = 1): FacadeRule => ({ property, driver: { kind: 'constant', value }, min, max, ease: 'linear' })
