import { describe, expect, it } from 'vitest'
import { WALL_CUT_HEIGHT, WALL_HEIGHT } from '../../core/constants'
import { useUI } from '../../core/ui'
import { cutWallIds } from './cutaway'
import { cutHeight, setCutWalls, useCutStore } from './cutStore'
import { at, wall, type Ends } from './testDocs'

const walls = (list: Record<string, Ends>) => Object.entries(list).map(([id, ends]) => wall(id, ends))

// A room around the origin; -z is north.
const room = walls({
  north: [-2, -2, 2, -2],
  east: [2, -2, 2, 2],
  south: [2, 2, -2, 2],
  west: [-2, 2, -2, -2],
})

const cut = (camera: { x: number; z: number }) => [...cutWallIds(room, camera)].sort()

describe('cutWallIds', () => {
  it('drops the wall between the camera and the house', () => {
    expect(cut(at(0, 10))).toEqual(['south'])
    expect(cut(at(0, -10))).toEqual(['north'])
  })

  it('drops both near walls when looking from a corner', () => {
    expect(cut(at(10, 10))).toEqual(['east', 'south'])
    expect(cut(at(-10, -10))).toEqual(['north', 'west'])
  })

  it('ignores which way round a wall was drawn', () => {
    const flipped = walls({ north: [2, -2, -2, -2], south: [-2, 2, 2, 2] })
    expect([...cutWallIds(flipped, at(0, 10))]).toEqual(['south'])
  })

  it('keeps a wall seen nearly edge-on', () => {
    // From far east and a little south, the south wall's face is at a grazing angle.
    expect(cut(at(20, 4))).toEqual(['east'])
  })

  it('keeps a wall through the centre', () => {
    const cross = walls({ ew: [-2, 0, 2, 0], ns: [0, -2, 0, 2] })
    expect(cutWallIds(cross, at(8, 8)).size).toBe(0)
  })

  it('drops nothing with the camera straight above the centre', () => {
    expect(cut(at(0, 0))).toEqual([])
  })

  it('handles no walls', () => {
    expect(cutWallIds([], at(5, 5)).size).toBe(0)
  })
})

describe('cutWallIds on curved walls', () => {
  const curved = (id: string, ends: Ends, bulge: number) => ({ ...wall(id, ends), bulge })

  it('drops the near half of a round room', () => {
    // West to east: positive bows north (-z), negative south.
    const tower = [curved('north', [-2, 0, 2, 0], 2), curved('south', [-2, 0, 2, 0], -2)]
    expect([...cutWallIds(tower, at(0, 10))]).toEqual(['south'])
    expect([...cutWallIds(tower, at(0, -10))]).toEqual(['north'])
  })

  it('judges a curved wall at the middle of its arc, and centres the house on the bows', () => {
    // The chord runs through the middle of the house; only the bow is on the camera's side.
    const bay = [curved('bay', [-2, 0, 2, 0], -2), wall('back', [-2, -2, 2, -2])]
    expect([...cutWallIds(bay, at(0, 10))]).toEqual(['bay'])
  })
})

describe('cutHeight', () => {
  it('follows the cutaway mode', () => {
    useCutStore.setState({ cut: new Set(['near']) })
    useUI.getState().setCutaway('up')
    expect(cutHeight('near')).toBe(WALL_HEIGHT)
    useUI.getState().setCutaway('down')
    expect(cutHeight('far')).toBe(WALL_CUT_HEIGHT)
    useUI.getState().setCutaway('cutaway')
    expect(cutHeight('near')).toBe(WALL_CUT_HEIGHT)
    expect(cutHeight('far')).toBe(WALL_HEIGHT)
    useUI.getState().setCutaway('up')
  })

  it('only publishes a set of cut walls that differs', () => {
    useCutStore.setState({ cut: new Set(['a', 'b']) })
    const before = useCutStore.getState().cut
    setCutWalls(new Set(['b', 'a']))
    expect(useCutStore.getState().cut).toBe(before)
    setCutWalls(new Set(['a', 'c']))
    expect([...useCutStore.getState().cut]).toEqual(['a', 'c'])
  })
})
