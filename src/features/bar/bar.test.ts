// v37 prototype (?bar): typed sizes and where the bar stands.
import { describe, expect, it } from 'vitest'
import { barPlace, EDGE_GAP, HANDLE_CLEAR } from './barPlace'
import { typedCentimetres, typedMetres } from './typedValue'

const METRES = { min: 0.3, max: 6, step: 0.01 }
const THICK = { min: 0.05, max: 0.6, step: 0.01 }

describe('a size typed on the object', () => {
  it('reads metres with a point, a comma, a unit or centimetres', () => {
    expect(typedMetres('1.5', METRES)).toBe(1.5)
    expect(typedMetres('1,5', METRES)).toBe(1.5)
    expect(typedMetres(' 1.5 m ', METRES)).toBe(1.5)
    expect(typedMetres('150 cm', METRES)).toBe(1.5)
  })

  it('holds the value in range and rounds it to the step', () => {
    expect(typedMetres('40', METRES)).toBe(6)
    expect(typedMetres('0.1', METRES)).toBe(0.3)
    expect(typedMetres('1.234', METRES)).toBe(1.23)
  })

  it('gives null for what is no number', () => {
    expect(typedMetres('', METRES)).toBeNull()
    expect(typedMetres('abc', METRES)).toBeNull()
    expect(typedMetres('1.2.3', METRES)).toBeNull()
    expect(typedMetres('1.5 ft', METRES)).toBeNull()
  })

  it('reads a thickness in centimetres unless it says metres or is under one', () => {
    expect(typedCentimetres('15', THICK)).toBe(0.15)
    expect(typedCentimetres('15 cm', THICK)).toBe(0.15)
    expect(typedCentimetres('0.15 m', THICK)).toBe(0.15)
    expect(typedCentimetres('0.2', THICK)).toBe(0.2)
    expect(typedCentimetres('200', THICK)).toBe(0.6)
  })
})

describe('where the bar stands', () => {
  const view = { width: 1440, height: 900 }
  const bar = { width: 400, height: 44 }
  const base = { bar, view, ceiling: 70, floor: 820 }

  it('stands above the object, clear of its arrows, centred on it', () => {
    const place = barPlace({ ...base, target: { left: 600, right: 800, top: 400, bottom: 600 } })
    expect(place).toEqual({ x: 500, y: 400 - HANDLE_CLEAR - 44, spot: 'above' })
  })

  it('goes below when there is no room above, and docks when there is room for neither', () => {
    expect(barPlace({ ...base, target: { left: 600, right: 800, top: 150, bottom: 300 } }).spot).toBe('below')
    expect(barPlace({ ...base, target: { left: 600, right: 800, top: 150, bottom: 700 } }).spot).toBe('docked')
  })

  it('docks above the tool bar when the object fills the view, is off it, or is behind the camera', () => {
    const docked = { x: 520, y: 820 - EDGE_GAP - 44, spot: 'docked' }
    expect(barPlace({ ...base, target: { left: 10, right: 1400, top: 300, bottom: 500 } })).toEqual(docked)
    expect(barPlace({ ...base, target: { left: 1500, right: 1700, top: 300, bottom: 500 } })).toEqual(docked)
    expect(barPlace({ ...base, target: null })).toEqual(docked)
  })

  it('docks on a window under 1024 wide', () => {
    expect(barPlace({ ...base, view: { width: 900, height: 700 }, target: { left: 300, right: 500, top: 300, bottom: 400 } }).spot).toBe('docked')
  })

  it('keeps clear of the screen edges', () => {
    expect(barPlace({ ...base, target: { left: 0, right: 40, top: 400, bottom: 500 } }).x).toBe(EDGE_GAP)
    expect(barPlace({ ...base, target: { left: 1400, right: 1440, top: 400, bottom: 500 } }).x).toBe(1440 - 400 - EDGE_GAP)
  })
})
