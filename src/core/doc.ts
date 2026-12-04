import type { HouseDoc } from './types'

export function emptyDoc(): HouseDoc {
  return { version: 1, walls: {}, openings: {}, floors: {}, roofs: {} }
}
