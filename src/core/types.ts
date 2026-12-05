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
/** the starting sizes the opening tool offers; an opening keeps its own size, not its preset */
export type OpeningPreset = 'door' | 'doubleDoor' | 'windowSmall' | 'windowTall'
/** what fills an opening's hole: nothing (a bare hole), a door, a double door, or glass */
export type OpeningFill = 'none' | 'door' | 'doubleDoor' | 'glass'
/** glass only: wooden frame and ledge, or a thin black steel frame without a ledge */
export type WindowStyle = 'classic' | 'modern'
export type RoofStyle = 'flat' | 'gable' | 'cone'
export type ColumnSection = 'square' | 'round'

export interface Wall {
  id: Id
  a: Vec2
  b: Vec2
  /** always 0 in v1; v2 curves */
  bulge: number
  paint: Record<Side, WallColor>
}
export interface Panes {
  /** 1..4 */
  across: number
  /** 1..3 */
  down: number
}
/** What an opening is, apart from where it sits. */
export interface OpeningSpec {
  /** metres along the wall */
  width: number
  height: number
  /** metres from the ground to the bottom of the hole; 0 for doors */
  sill: number
  fill: OpeningFill
  /** used only when fill is 'glass' */
  style: WindowStyle
  /** used only when fill is 'glass' */
  panes: Panes
}
export interface Opening extends OpeningSpec {
  id: Id
  wallId: Id
  /** metres from wall.a to the opening centre, along the arc */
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
  /**
   * One per edge: bulges[i] bends the edge from nodes[i] to nodes[(i + 1) % n],
   * with the same meaning and sign as Wall.bulge (0 = straight).
   */
  bulges: number[]
  style: RoofStyle
  /** gable and cone */
  pitchDeg: number
  ridgeAlongFirstEdge: boolean
  /** metres the roof reaches past its outline, 0..1 */
  overhang: number
  /** metres above or below the wall tops (WALL_HEIGHT) where the roof sits, -1..1 */
  baseOffset: number
  /** flat only: the slab's thickness, 0.1..0.5 */
  slabThickness: number
}
export interface Column {
  id: Id
  /** centre on the ground */
  at: Vec2
  section: ColumnSection
  /** metres across (side of the square, or diameter), 0.1..0.6 */
  width: number
  /** metres, 0.5..6 */
  height: number
}

export interface HouseDoc {
  version: 2
  walls: Record<Id, Wall>
  openings: Record<Id, Opening>
  floors: Record<Id, FloorShape>
  roofs: Record<Id, RoofShape>
  columns: Record<Id, Column>
}

export type ToolId = 'select' | 'wall' | 'room' | 'opening' | 'floor' | 'roof' | 'paint' | 'column'
export type CutawayMode = 'up' | 'cutaway' | 'down'
export type ShapeKind = 'floor' | 'roof'
export type SelectionKind = 'wall' | 'opening' | 'floor' | 'roof' | 'column'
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
  /** '1'..'8' */
  hotkey: string
  /** rendered in the options card */
  Options?: FC
}
export interface FeatureDef {
  tools: ToolDef[]
  /** always mounted inside <Canvas>: renders this feature's doc objects, previews and handles */
  Layer: FC
  /**
   * The options card for a selected object of this kind, shown under the select tool.
   * It edits the selected object directly, one commit per change.
   */
  selectionOptions?: Partial<Record<SelectionKind, SelectionPanel>>
}
export interface SelectionPanel {
  /** the card's heading, e.g. "Roof" */
  label: string
  Options: FC
}
