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

/** A storey. Levels stack in doc order, ground first; each stands on the top of the one below. */
export interface Level {
  id: Id
  /** metres from this level's base to its walls' tops, 2.4..4 */
  height: number
}
/** A straight stair that climbs exactly its own level's height. */
export interface Stair {
  id: Id
  levelId: Id
  /** the middle of the bottom step's front edge, on the level's base */
  at: Vec2
  /** which way it climbs: 0 = +x, 1 = +z, 2 = -x, 3 = -z */
  dir: 0 | 1 | 2 | 3
  /** metres, 0.9..1.2 */
  width: number
}

export interface Wall {
  id: Id
  levelId: Id
  a: Vec2
  b: Vec2
  /** always 0 in v1; v2 curves */
  bulge: number
  paint: Record<Side, WallColor>
  /**
   * A tall wall rises past its level. At most one of these is set; neither = its level's wall height.
   * `heightTo`: the id of a level above whose top it reaches (it follows that level's height).
   * `height`: metres from its level's floor. Either way `wallTop` (core/levels) clamps it to the stack.
   */
  heightTo?: Id
  height?: number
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
  levelId: Id
  nodes: Vec2[]
  material: FloorMaterial
  /** a platform's height above its level's floor, 0..1.2 m; 0 = a flat floor as before v5 */
  height: number
  /** the paint of a platform's sides */
  sidePaint: WallColor
}
/** A hole cut in an upper level's floor slab, so the level below shows through (a double-height space). */
export interface Void {
  id: Id
  /** never the ground: the level whose slab it cuts */
  levelId: Id
  /** at least 3 points, straight edges */
  nodes: Vec2[]
  /** a railing along every edge that does not run along a wall of the level */
  railing: boolean
}
export interface RoofShape {
  id: Id
  /** the level whose wall tops the roof sits on */
  levelId: Id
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
  /** metres the roof reaches past the outer face of the walls under its outline (0 = flush), 0..1 */
  overhang: number
  /** metres above or below its level's wall tops where the roof sits, -1..1 */
  baseOffset: number
  /** flat only: the slab's thickness, 0.1..0.5 */
  slabThickness: number
}
export interface Column {
  id: Id
  levelId: Id
  /** centre on the ground */
  at: Vec2
  section: ColumnSection
  /** metres across (side of the square, or diameter), 0.1..0.6 */
  width: number
  /** metres, 0.5..6 */
  height: number
}

export interface HouseDoc {
  version: 4
  /** ground first; never empty, and levels[0].id is GROUND_LEVEL_ID */
  levels: Level[]
  walls: Record<Id, Wall>
  openings: Record<Id, Opening>
  floors: Record<Id, FloorShape>
  roofs: Record<Id, RoofShape>
  columns: Record<Id, Column>
  stairs: Record<Id, Stair>
  voids: Record<Id, Void>
}

export type ToolId = 'select' | 'wall' | 'room' | 'opening' | 'floor' | 'roof' | 'paint' | 'column' | 'stair'
/** up: all shown; roofOff: roofs hidden; cutaway: near walls of the active level low; down: active level's walls low */
export type CutawayMode = 'up' | 'roofOff' | 'cutaway' | 'down'
export type ShapeKind = 'floor' | 'roof' | 'void'
export type SelectionKind = 'wall' | 'opening' | 'floor' | 'roof' | 'column' | 'stair' | 'void'
/** what the floor tool draws: a floor (or platform), or a void in the active level's slab */
export type FloorMode = 'floor' | 'void'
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
  /** '1'..'9' */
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
