import { DEFAULT_SITE, GROUND_LEVEL_ID, LOT_DEFAULT, WALL_HEIGHT } from './constants'
import type { HouseDoc } from './types'

export function emptyDoc(): HouseDoc {
  return {
    version: 37, // v40 (save v25); v42 (save v26): railings linked to an edge; v45 (save v27): the street's style; v46 (save v28): Smooth points; v47 (save v29): hex tiling; v48 (save v30): followers; v49 (save v31): room followers; v50 (save v32): shapes on floors and roofs; v52 (save v33): plants' shapes and seeds; v53 (save v34): the four kinds of street; v55 (save v35): landings and styles of stairs and railings; v56 (save v36): the edges of single slabs and the rims of single holes; v57 (save v37): glass doors that swing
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
