// v53 (SPEC v53 rules 7 to 13): what a neighbour's house is made from, and what it is made of.
import type { Faces } from './faces'
import type { Paint } from './paints'

/** what stands past one end of a house's lot: another lot, our own, a road, or nothing we know */
export type Beside = 'house' | 'ours' | 'road' | 'open'

/** what the next house in the row must not have again */
export interface Worn {
  front: string
  wall: Paint
  /** the front of the house before that one, where a street minds that too */
  earlier?: string
}

/** The lot's own frame: x across the frontage from its middle, z 0 on its front edge and falling to -d at its back. */
export interface HouseSite {
  w: number
  d: number
  seed: number
  /** as seen from the street */
  left: Beside
  right: Beside
  before: Worn | null
}

/** how wide the crowns of a suburb's trees may be */
export const LAWN_TREE = 4.6
export const TALL_TREE = 5.8
/** and of the fruit trees of a village's orchards */
export const FRUIT_TREE = 3
/** the pieces a hedge along a lane is planted in: how long each is, how deep and how high */
export const HEDGE = { long: 1.6, short: 0.5, deep: 0.6, high: 1.1 } as const

export interface HousePlant {
  kind: 'garden-tree' | 'lawn-tree' | 'tall-tree' | 'fruit-tree' | 'shrub' | 'front-shrub' | 'bed-shrub' | 'tub-shrub' | 'pot' | 'hedge' | 'short-hedge'
  x: number
  y: number
  z: number
}

export interface Rect {
  x0: number
  x1: number
  z0: number
  z1: number
}

export interface NeighbourHouse {
  worn: Worn
  /** drawn, and casts */
  solid: Faces
  /** the panes, each with the number of the room behind it */
  glass: Faces
  /** what bounced light meets in its place; never drawn */
  hull: Faces
  plants: HousePlant[]
  /** the paved ground of its lot, all but its driveway */
  paved: Rect[]
  /** where a car drives in from the street */
  drive?: Rect
}

export type HouseBuilder = (site: HouseSite) => NeighbourHouse
