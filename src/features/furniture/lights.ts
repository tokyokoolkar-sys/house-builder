// v21: what the light fixtures share in the New look (SPEC v21 L5, L6): their warm colour, the one material their lit
// part glows with, and how bright each kind's light is. Classic uses none of it (L4): a fixture there is drawn in its
// finish like any piece.
import { MeshStandardMaterial } from 'three'
import type { FurnitureKind } from '../../core/types'
import { MARKED } from '../../scene/atmosphere/glow'

/** the warm white of a lit fixture: its glow and its light */
export const LIGHT_COLOR = '#ffd2a0'
/** how strongly a lit part glows */
export const LIGHT_GLOW = 1.6

/** One material for every lit part in New (a lens, a diffuser, a shade), shared by all fixtures; v51: marked to glow. */
export const LIGHT_MATERIAL = new MeshStandardMaterial({ color: '#fff6ea', emissive: LIGHT_COLOR, emissiveIntensity: LIGHT_GLOW, roughness: 0.6, ...MARKED, opacity: 2 })

/**
 * Each fixture kind's light, candela (SPEC v21 L6). Starting values: one ceiling light should visibly light its room at
 * midnight and not blow it out in the afternoon; they are tuned by looking.
 */
export const FIXTURE_INTENSITY: Partial<Record<FurnitureKind, number>> = {
  // Tuned by looking (2026-12-13, v21-lights at midnight and 14:45): three times the brief's first values lights a room
  // plainly at night and clips nothing in the afternoon.
  'ceiling-light': 9,
  pendant: 7.5,
  'wall-light': 4.5,
  'floor-lamp': 6,
  'table-lamp': 3.6,
}

/** a kind's light, 0 for a kind that has none */
export const fixtureIntensity = (kind: string): number => (FIXTURE_INTENSITY as Record<string, number | undefined>)[kind] ?? 0
