import type { FC } from 'react'
import type { Vector3 } from 'three'

export interface Vec2 {
  x: number
  z: number
}
export type Vec3 = Vector3

export type Id = string
/** left = left of the direction a→b, seen from above */
export type Side = 'left' | 'right'
export type WallColor = 'chalk' | 'sand' | 'sage' | 'clay' | 'slate' | 'ink'
export type FloorMaterial = 'oak' | 'tile' | 'stone' | 'concrete'
export type OpeningKind = 'door' | 'doubleDoor' | 'windowSmall' | 'windowTall'
export type RoofStyle = 'flat' | 'gable'

export interface Wall {
  id: Id
  a: Vec2
  b: Vec2
  /** always 0 in v1; v2 curves */
  bulge: number
  paint: Record<Side, WallColor>
}
export interface Opening {
  id: Id
  wallId: Id
  kind: OpeningKind
  /** metres from wall.a to the opening centre */
  offset: number
  flip: boolean
}
export interface FloorShape {
  id: Id
  nodes: Vec2[]
  material: FloorMaterial
}
export interface RoofShape {
  id: Id
  nodes: Vec2[]
  style: RoofStyle
  pitchDeg: number
  ridgeAlongFirstEdge: boolean
}

export interface HouseDoc {
  version: 1
  walls: Record<Id, Wall>
  openings: Record<Id, Opening>
  floors: Record<Id, FloorShape>
  roofs: Record<Id, RoofShape>
}

export type ToolId = 'select' | 'wall' | 'room' | 'opening' | 'floor' | 'roof' | 'paint'
export type CutawayMode = 'up' | 'cutaway' | 'down'
export type ShapeKind = 'floor' | 'roof'
export type SelectionKind = 'wall' | 'opening' | 'floor' | 'roof'
export interface Selection {
  kind: SelectionKind
  id: Id
}
export interface HoveredNode {
  kind: ShapeKind
  id: Id
  index: number
}

export interface ToolDef {
  id: ToolId
  label: string
  /** '1'..'7' */
  hotkey: string
  /** rendered in the options card */
  Options?: FC
}
export interface FeatureDef {
  tools: ToolDef[]
  /** always mounted inside <Canvas>: renders this feature's doc objects, previews and handles */
  Layer: FC
}
