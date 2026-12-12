import { GROUND_LEVEL_ID, WALL_HEIGHT } from './constants'
import type { HouseDoc } from './types'

export function emptyDoc(): HouseDoc {
  return {
    version: 14,
    levels: [{ id: GROUND_LEVEL_ID, height: WALL_HEIGHT }],
    walls: {},
    openings: {},
    floors: {},
    roofs: {},
    columns: {},
    stairs: {},
    voids: {},
    rooms: {},
    shapes: {},
    repeats: {},
    railings: {},
    furniture: {},
    customColors: [],
  }
}
