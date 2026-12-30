// v53 (SPEC v53 rule 10): what the neighbours are painted with. A house names its paints; the Site card's Neighbours switch
// chooses which colours the names stand for, so it changes no shape.
import type { Clay } from '../../../core/clay'
export const PAINTS = [
  'wall0', 'wall1', 'wall2', 'wall3', 'wall4',
  'accent0', 'accent1', 'accent2',
  'roof0', 'roof1', 'roof2',
  'door0', 'door1', 'door2',
  'trim', 'path', 'dark', 'wood', 'blind', 'glass',
] as const
export type Paint = (typeof PAINTS)[number]

export const WALLS = ['wall0', 'wall1', 'wall2', 'wall3', 'wall4'] as const
export const ACCENTS = ['accent0', 'accent1', 'accent2'] as const
export const ROOFS = ['roof0', 'roof1', 'roof2'] as const
export const DOORS = ['door0', 'door1', 'door2'] as const

export type Palette = Record<Paint, string>

/** one family of near tones */
const CLAY: Palette = {
  wall0: '#d9cfc0', wall1: '#cabfae', wall2: '#e1d9cc', wall3: '#bfb3a2', wall4: '#d2c5b2',
  accent0: '#d9cfc0', accent1: '#b3a897', accent2: '#c4b8a7',
  roof0: '#a69f93', roof1: '#9a9388', roof2: '#b1aa9e',
  door0: '#a8998a', door1: '#9c8f80', door2: '#b0a292',
  trim: '#ebe5da', path: '#cbc6bb', dark: '#7d756a', wood: '#b5a48f', blind: '#cfc6b6', glass: '#544f49',
}

/** the same with two quiet tones let in: a worn brick, and a grey green on the doors */
const COLOUR: Palette = {
  wall0: '#d9cfc0', wall1: '#ded5c8', wall2: '#c3ae9e', wall3: '#d4c9b9', wall4: '#b39d8d',
  accent0: '#c3ae9e', accent1: '#b39d8d', accent2: '#b2b4a8',
  roof0: '#8b857c', roof1: '#917d71', roof2: '#7d7871',
  door0: '#7f8a80', door1: '#8a6f5c', door2: '#6f7a80',
  trim: '#efe9de', path: '#cbc6bb', dark: '#6b655c', wood: '#b0906f', blind: '#cfc6b6', glass: '#544f49',
}

export const PALETTES = { clay: CLAY, colour: COLOUR } as const

/** What the neighbours are painted in: plain clay, or with the two quiet tones let in (SPEC v53 rule 20). */
export const paletteFor = (clay: Clay): Palette => (clay === 'on' ? PALETTES.clay : PALETTES.colour)
