import type { HouseDoc } from './types'

export function emptyDoc(): HouseDoc {
  return { version: 2, walls: {}, openings: {}, floors: {}, roofs: {}, columns: {} }
}
