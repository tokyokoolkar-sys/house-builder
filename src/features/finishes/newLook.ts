// The New look's values per kind (SPEC v21 rule B2): how strong a kind's normal map is, and where New's roughness and
// metalness differ from Classic's. A kind not listed has strength 0.5 and Classic's roughness and metalness. The user
// tunes these at the end, so they are plain numbers in one table.
import type { FinishFamily } from '../../core/finishes'

export interface NewSurface {
  /** how far the normal map tilts the surface (the material's normalScale) */
  strength: number
  roughness?: number
  metalness?: number
}

const DEFAULT_STRENGTH = 0.5

const NEW_SURFACE: Partial<Record<FinishFamily, Record<string, Partial<NewSurface>>>> = {
  wall: { brick: { strength: 1.0 }, stone: { strength: 1.2 }, wood: { strength: 0.6 }, concrete: { strength: 0.25 } },
  floor: {
    oak: { strength: 0.3, roughness: 0.55 },
    tile: { strength: 0.8, roughness: 0.35 },
    stone: { strength: 1.0 },
    concrete: { strength: 0.25 },
    carpet: { strength: 0.3 },
    herringbone: { strength: 0.5, roughness: 0.55 },
    lawn: { strength: 0.4 },
    gravel: { strength: 0.8 },
    paving: { strength: 0.9 },
    deck: { strength: 0.7 },
  },
  roof: {
    shingle: { strength: 1.0 },
    metal: { strength: 0.8, roughness: 0.35, metalness: 0.6 },
    clayTile: { strength: 1.0 },
    membrane: { strength: 0.2 },
  },
  trim: {
    painted: { roughness: 0.6 },
    wood: { strength: 0.3 },
    metal: { roughness: 0.3, metalness: 0.7 },
  },
  stair: {
    wood: { strength: 0.3 },
    metal: { roughness: 0.3, metalness: 0.7 },
  },
}

/** The New values for a kind. Roughness and metalness are absent where New keeps Classic's. */
export function newSurface(family: FinishFamily, kind: string): NewSurface {
  const entry = NEW_SURFACE[family]?.[kind]
  return { ...entry, strength: entry?.strength ?? DEFAULT_STRENGTH }
}
