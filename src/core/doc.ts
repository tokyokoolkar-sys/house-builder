import { DEFAULT_SITE, GROUND_LEVEL_ID, LOT_DEFAULT, WALL_HEIGHT } from './constants'
import type { HouseDoc } from './types'

export function emptyDoc(): HouseDoc {
  return {
    version: 25, // v40 (save v25)
    levels: [{ id: GROUND_LEVEL_ID, height: WALL_HEIGHT }],
    walls: {},
    openings: {},
    floors: {},
    roofs: {},
    columns: {},
    stairs: {},
    voids: {},
    rooms: {},
    roomLabels: {},
    shapes: {},
    repeats: {},
    railings: {},
    furniture: {},
    customColors: [],
    lot: { w: LOT_DEFAULT, d: LOT_DEFAULT },
    site: { ...DEFAULT_SITE },
  }
}
