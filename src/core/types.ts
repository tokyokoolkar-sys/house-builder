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
/** The 16 named colours every finish can take (v1–v5's six wall colours keep their names). */
export type PaletteColor =
  | 'chalk'
  | 'linen'
  | 'sand'
  | 'ochre'
  | 'terracotta'
  | 'clay'
  | 'rose'
  | 'olive'
  | 'sage'
  | 'forest'
  | 'teal'
  | 'sky'
  | 'stone'
  | 'slate'
  | 'charcoal'
  | 'ink'
/** a palette name, or any colour as '#rrggbb' (lower case); read it through resolveColor (core/finishes) */
export type ColorRef = PaletteColor | `#${string}`
/**
 * v40 (save v25, SPEC v40 rule 2): a Poly Haven texture on a finish, by its catalog id. `scale` 0.1–10 (2 draws it twice
 * as big); `turn` quarter turns. v47 (save v29, SPEC v47 rule 1): `hex`, hex tiling on or off as the user set it;
 * absent = the texture's default (hexRules.ts).
 */
export interface CatalogTexture {
  id: string
  scale: number
  turn: 0 | 1 | 2 | 3
  hex?: boolean
}
/**
 * What a surface is made of and its colour. Textured kinds show their pattern tinted by the colour. v40: a catalog
 * texture, when there is one, is drawn instead in the New look (its colour is then the texture's mean).
 */
export interface Finish<K extends string> {
  kind: K
  color: ColorRef
  texture?: CatalogTexture
}
export type WallFinishKind = 'plaster' | 'brick' | 'wood' | 'stone' | 'concrete'
/** v19: the last five are ground finishes (SPEC v19 rule 5), drawn on floors on the lot. v24: glass, drawn floors only (SPEC v24 F1) */
export type FloorFinishKind = 'oak' | 'tile' | 'stone' | 'concrete' | 'carpet' | 'herringbone' | 'lawn' | 'gravel' | 'paving' | 'deck' | 'water' | 'glass'
/** membrane is for flat roofs only */
export type RoofFinishKind = 'shingle' | 'metal' | 'clayTile' | 'membrane'
/** frames, door leaves, columns, railings */
export type TrimFinishKind = 'painted' | 'wood' | 'metal'
export type StairFinishKind = 'wood' | 'concrete' | 'metal'
/** wall sides, lower bands, platform sides, roof ends, ceilings */
export type WallFinish = Finish<WallFinishKind>
export type FloorFinish = Finish<FloorFinishKind>
export type RoofFinish = Finish<RoofFinishKind>
export type TrimFinish = Finish<TrimFinishKind>
export type StairFinish = Finish<StairFinishKind>
/** A wall side's lower band: a second finish from the wall's own floor up to `height`. */
export interface LowerBand {
  /** metres, 0.3..2.0, step 0.1 */
  height: number
  finish: WallFinish
}
/** the starting sizes the opening tool offers; an opening keeps its own size, not its preset */
export type OpeningPreset = 'door' | 'doubleDoor' | 'windowSmall' | 'windowTall' | 'glassWall'
/** what fills an opening's hole: nothing (a bare hole), a door, a double door, or glass */
export type OpeningFill = 'none' | 'door' | 'doubleDoor' | 'glass'
/** glass only: wooden frame and ledge, or a thin black steel frame without a ledge */
export type WindowStyle = 'classic' | 'modern'
export type RoofStyle = 'flat' | 'gable' | 'cone' | 'hip' | 'shed' | 'butterfly' | 'mansard' // v15: hip, shed and butterfly (SPEC v15 rules 13–15); v17: mansard (SPEC v17 rule 11)
/** v17: a dormer's roof and front: a gable or a shed (SPEC v17 rule 12) */
export type DormerStyle = 'gable' | 'shed'
export type ColumnSection = 'square' | 'round'

/** A storey. Levels stack in doc order, ground first; each stands on the top of the one below. */
export interface Level {
  id: Id
  /** metres from this level's base to its walls' tops, 2.4..4 */
  height: number
  /**
   * v13: metres above the ground where its floor is; absent = stacked on the level below (its base + height +
   * SLAB_THICKNESS). `HouseDoc.levels` is always sorted by base (core/levels `levelBase`). Never on the ground.
   */
  base?: number
  /**
   * the edges of all the slabs and drawn floors of this level, and the rims of the holes in them, where one has no paint of its
   * own (v56: RoomFinish.edge, FloorShape.edge, and `rim` of a hole); absent = the wall standing on it, else the ceiling of the
   * room below. Never on the ground
   */
  slabEdge?: WallFinish
}
/** v12: a stair's plan. l = a quarter turn on a landing, u = a half turn on a landing, spiral = round a post. */
export type StairKind = 'straight' | 'l' | 'u' | 'spiral'
/** v55 (SPEC v55 rule 1): a landing of a stair, and the way the stair turns on it, seen climbing. */
export interface StairBend {
  /** the risers of the flight before it, at least STAIR_SPLIT_MIN */
  steps: number
  turn: Side
  /** a half turn, back beside the flight before; absent = a quarter turn */
  half?: true
  /** a half turn with nothing between its two flights, as a U had before v55; absent = STAIR_WELL apart */
  close?: true
}
/** v55 (SPEC v55 rule 14): a finished look; a part without one is Plain. */
export type StairStyle = 'classic' | 'steelWood' | 'glass' | 'plaster'
/** v55 (SPEC v55 rule 15): the colours a hand chose, which a change of style leaves alone. */
export interface PickedColours {
  wood?: true
  frame?: true
}
/** A stair that climbs exactly its own level's height. */
export interface Stair {
  id: Id
  levelId: Id
  /** the middle of the bottom step's front edge, on the level's base */
  at: Vec2
  /** which way it climbs: 0 = +x, 1 = +z, 2 = -x, 3 = -z */
  dir: 0 | 1 | 2 | 3
  /** metres; v12: 0.6..2.0 (0.9..1.2 before) */
  width: number
  finish: StairFinish
  /** v12: absent = 'straight' */
  kind?: StairKind
  /** v12, l/u/spiral: which way it turns, seen climbing; absent = 'left' */
  turn?: Side
  /** v12, l/u: the risers before the landing; absent = half of them, rounded down */
  split?: number
  /**
   * v55 (save v35, SPEC v55 rules 1 and 2): its landings from the foot up, none of them for a straight stair. With it,
   * even empty, `kind`, `turn` and `split` are the spiral's alone; a spiral keeps it unused. Absent = as `kind` says.
   */
  bends?: StairBend[]
  /** v12: a railing round the hole it cuts in the floor above; absent = none (stairs placed before v12) */
  railing?: boolean
  /** v13: metres above its level's floor where it stands (on a platform); absent = 0 */
  base?: number
  /** v13: metres from its bottom to its top; absent = up to the next level's floor (core/levels `stairRise`) */
  climb?: number
  /** v15: which flights carry a handrail, seen climbing; v55 (SPEC v55 rule 11): 'auto' = every open side; absent = none */
  handrail?: 'left' | 'right' | 'both' | 'auto'
  /** v55 (save v35, SPEC v55 rule 14): absent = Plain, as drawn before v55; a spiral is always drawn Plain */
  style?: StairStyle
  /** v55 (SPEC v55 rule 15): with a style, the colour of all but its wood and glass; its wood is `finish` */
  frame?: TrimFinish
  /** v55 (SPEC v55 rule 15): with a style, which of its two colours a hand chose; absent = neither */
  picked?: PickedColours
  /** v56 (save v36, SPEC v56 rule 3): the rim of the hole it cuts in the floor above; absent = as the edge of the slab it is in */
  rim?: WallFinish
  /** v25 (save v20, SPEC V20): metres of tread depth, 0.23..0.30 in 0.01 steps; absent = STAIR_TREAD (0.28) */
  going?: number
  /** v14: not drawn, though it still counts for joins, rooms, slabs and cuts; absent = shown */
  hidden?: true
  /** v14: drawn, but never selectable; absent = unlocked */
  locked?: true
}

export interface Wall {
  id: Id
  levelId: Id
  a: Vec2
  b: Vec2
  /** always 0 in v1; v2 curves */
  bulge: number
  /** each side's finish; whole objects are replaced on edit, never changed in place */
  finish: Record<Side, WallFinish>
  /** a side's lower band, when it has one */
  band?: Partial<Record<Side, LowerBand>>
  /**
   * A tall wall rises past its level. At most one of these is set; neither = its level's wall height.
   * `heightTo`: the id of a level above whose top it reaches (it follows that level's height).
   * `height`: metres from its level's floor. Either way `wallTop` (core/levels) clamps it to the stack.
   */
  heightTo?: Id
  height?: number
  /** v12: metres, WALL_THICKNESS_MIN..MAX (core/wallFaces); absent = WALL_THICKNESS */
  thickness?: number
  /**
   * v12: signed metres from the drawn line to the middle of the body, along the left normal of a→b;
   * absent = 0, centred. Faces: left = thickness/2 + offset, right = thickness/2 - offset (core/wallFaces).
   */
  offset?: number
  /** v13: metres above its level's floor where its bottom is (on a platform); absent = 0. Its top stays `wallTop`. */
  base?: number
  /** v15: the wall rises to the underside of the pitched roof above it; absent = it keeps its own height */
  toRoof?: true
  /**
   * v17: a low wall's top, metres from its level's floor, LOW_WALL_MIN..its level's wall height (SPEC v17 rule 8).
   * Exclusive with height, heightTo and toRoof; absent = as before.
   */
  low?: number
  /** v16: a facade layer on each face, keyed by side like `finish`; absent = none */
  facade?: Partial<Record<Side, Facade>>
  /** v14: not drawn, though it still counts for joins, rooms, slabs and cuts; absent = shown */
  hidden?: true
  /** v14: drawn, but never selectable; absent = unlocked */
  locked?: true
  /**
   * v42 (save v26, SPEC v42 P1): the finish of both its end faces, and of the face at its top; absent, each wears its
   * outside face's (the side with no room beside it; side A on a lone wall or a partition) at that height.
   */
  ends?: WallFinish
  top?: WallFinish
}
export interface Panes {
  /** 1..4 */
  across: number
  /** 1..3 */
  down: number
}
/** v16: an opening's outline on the wall: a rectangle (as before), an arch (straight jambs, a curved head) or a circle. */
export type OpeningShape = 'rect' | 'arch' | 'round'
/** v21 (save v16): glass, in an opening or a railing: a pattern, its size (a rib's width or a block's size, metres), a tint and a roughness 0..1 */
export interface Glass {
  pattern: GlassPattern
  size: number
  tint: GlassTint
  roughness: number
  /** v24 (save v19): a stack-bond block grid (SPEC v24 G1), metres: a block's width and height, and the joint between blocks; absent = the square tile of `size` */
  block?: { w: number; h: number; joint: number }
}
export type GlassPattern = 'none' | 'ribs' | 'blocks' | 'hammered'
/**
 * v34 (save v21, SPEC v34 rule 2): an opening's glass thickness: a preset, or a custom one-slab thickness in whole
 * millimetres, 4 to 100. Absent is Thin.
 */
export type GlassUnit = { kind: 'thin' | 'single' | 'laminated' | 'double' | 'triple' | 'block' } | { kind: 'custom'; mm: number }
export type GlassUnitKind = GlassUnit['kind']
export type GlassTint = 'clear' | 'grey' | 'bronze' | 'green' | 'blue'
/** What an opening is, apart from where it sits. */
export interface OpeningSpec {
  /** metres along the wall */
  width: number
  height: number
  /** v16: absent = rect; a round opening's height is its width */
  shape?: OpeningShape
  /** v16: an arch's rise, metres from its springing line to the top of its head; absent = width / 2 (a semicircle). Arch only. */
  rise?: number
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
  /** v21 (save v16): the glass in the opening (used only when fill is 'glass'); absent = DEFAULT_GLASS */
  glass?: Glass
  /** v25 (save v20, SPEC V5): fixed or sliding glass; absent = sliding, except block glass, which is fixed (glassFixed) */
  glazing?: 'fixed' | 'sliding'
  /** v34 (save v21, SPEC v34 rule 2): the glass unit's thickness and layers; absent = Thin, one 1 cm pane as before */
  unit?: GlassUnit
  /** the frame (glass and doors); a bare hole shows none */
  frame: TrimFinish
  /** the door leaf or leaves; kept, unused, while the fill is not a door */
  leaf: TrimFinish
  /**
   * v12: where the frame sits in the wall's depth: flush with the wall's left face, in the middle of its body,
   * or flush with its right face (sides of a→b, as Wall.finish). Absent = 'middle', as before v12.
   */
  depth?: OpeningDepth
  /** v14: not drawn, though it still counts for joins, rooms, slabs and cuts; absent = shown */
  hidden?: true
  /** v14: drawn, but never selectable; absent = unlocked */
  locked?: true
}
export type OpeningDepth = Side | 'middle'
/** v16: a facade layer's look: vertical louvres, horizontal louvres, a perforated screen, or boards. v36: or a pattern. */
export type FacadeKind = 'louvreV' | 'louvreH' | 'screen' | 'boards' | 'pattern'
/** v16: a layer standing just in front of one face of a wall (SPEC v16 rules 12–15). Lengths in metres. */
export interface Facade {
  kind: FacadeKind
  /** metres from the face to the layer's back */
  gap: number
  /** each member's depth out from the wall */
  depth: number
  /** each member's width (louvres, boards) or the panel's thickness (screen) */
  size: number
  /** centre to centre (louvres, boards) or hole pitch (screen) */
  spacing: number
  finish: TrimFinish
  /** louvres only: the layer runs across the wall's openings too */
  overOpenings?: true
  /** v36 (save v22, SPEC v36 rule 2): the cell, layout and rules; present exactly when kind is 'pattern' */
  pattern?: FacadePattern
  /** v38 (save v23, SPEC v38 rule 12): a wall face's place in a wrap round corners; only on a wall's pattern layer */
  wrap?: FacadeWrap
}
/**
 * v38 (save v23, SPEC v38 rule 12): one face of a wrap. Every face of a wrap holds the same layer (rule 20) and its
 * own `at` and `back`: `at` is the wrap's face metres at the point of this face's line beside the wall's start node
 * (its end node when `back`), and `back` says the wrap runs b → a along this wall.
 */
export interface FacadeWrap {
  /** shared by every face of the wrap, 1..64 characters */
  id: string
  at: number
  back: boolean
}
/**
 * v36 (save v22, SPEC v36 rule 2): a cell repeated over a face by a layout, each copy changed by the rules. Lengths in
 * metres on the face, from the face's start (the wall's start node, or the screen's first) and its bottom.
 */
export interface FacadePattern {
  cell: FacadeCell
  /** fixed: the cell's own size, trimmed at the face's ends; stretch: a whole number of cells over the face; count: countX × countY */
  fit: 'fixed' | 'stretch' | 'count'
  /** count only: cells across and up, 1..400 */
  countX: number
  countY: number
  /** the joint between cells across and up, 0..0.5 */
  jointX: number
  jointY: number
  /** fractions 0..1 of a pitch: row j shifts sideways by j·rowOffset pitches (mod 1), column i up by i·colOffset */
  rowOffset: number
  colOffset: number
  /** the layout's start on the face, -10..10 */
  offsetX: number
  offsetY: number
  /** a copy meeting an opening's clear rectangle is dropped (skip) or cut round it (cut) */
  atOpenings: 'skip' | 'cut'
  /** a rectangle on the face the pattern fills; absent = the whole face */
  band?: { x0: number; x1: number; y0: number; y1: number }
  /** applied in order; two on one property add */
  rules: FacadeRule[]
  /** the preset it started from, by name */
  preset?: string
}
/** v36: the repeated box, w × h on the face and d out of it, holding at most CELL_PARTS_MAX parts. */
export interface FacadeCell {
  w: number
  h: number
  d: number
  parts: CellPart[]
}
export type CellPartKind = 'box' | 'wedge' | 'cylinder' | 'prism' | 'panel' | 'mesh'
/**
 * v36: one solid of a cell. (x, y, z) is its centre from the cell's centre on the face, z out of the face; sizes in
 * metres; pitch, yaw and roll in degrees. A mesh is a woven sheet whose open ratio is fixed at 0.5.
 */
export interface CellPart {
  kind: CellPartKind
  x: number
  y: number
  z: number
  sx: number
  sy: number
  sz: number
  pitch: number
  yaw: number
  roll: number
  material: FacadeMaterial
  /** prism only, at least 3 points: its outline across the face (x along, z up, as a Vec2 holds them) */
  outline?: Vec2[]
  /** panel only: a perforated sheet; open is its open ratio 0..0.8 */
  holes?: { shape: 'round' | 'square'; pitch: number; open: number }
}
export type FacadeMaterialKind = 'brick' | 'terracotta' | 'corten' | 'aluminium' | 'timber' | 'grc' | 'concrete' | 'painted' | 'glass'
/** v36: what a cell part is made of, and its colour */
export interface FacadeMaterial {
  kind: FacadeMaterialKind
  color: ColorRef
}
export type FacadeRuleProperty = 'push' | 'turn' | 'tilt' | 'size' | 'omit' | 'shade' | 'open'
export type FacadeEase = 'linear' | 'in' | 'out' | 'inOut' | 'step'
/**
 * v36: a driver's value 0..1 at a copy, eased, sets a property between min and max: push (metres out of the face),
 * turn (degrees about the cell's vertical axis), tilt (about its horizontal axis along the face), size (a scale),
 * shade (darker − or lighter +, a fraction), open (a panel's open ratio). Omit drops the copy where the eased value is
 * at least 0.5 (min and max unused).
 */
export interface FacadeRule {
  property: FacadeRuleProperty
  driver: FacadeDriver
  min: number
  max: number
  ease: FacadeEase
}
/**
 * v36: a number 0..1 over the face. Positions are face metres from its start and bottom (a curve's points as Vec2s,
 * x along, z up). Wave: direction in degrees (0 along the face, 90 up it), length in metres, phase 0..1. Image:
 * greyscale bytes, base64, width × height at most 64 × 64, white = 1, stretched over the face or band.
 */
export type FacadeDriver =
  | { kind: 'constant'; value: number }
  | { kind: 'wave'; direction: number; length: number; phase: number }
  | { kind: 'point'; x: number; y: number; radius: number }
  | { kind: 'curve'; points: Vec2[]; radius: number }
  | { kind: 'noise'; scale: number; seed: number }
  | { kind: 'height' }
  | { kind: 'openings'; radius: number }
  | { kind: 'image'; data: string; width: number; height: number }
export type FacadeDriverKind = FacadeDriver['kind']
export interface FloorShape {
  id: Id
  levelId: Id
  nodes: Vec2[]
  /** v19: one per edge (edge i runs nodes[i] → nodes[i+1]), as Wall.bulge and RoofShape.bulges; absent = all straight */
  bulges?: number[]
  /** v46 (SPEC v46 rule 1): one per point, true = Smooth; absent = every point Sharp (written only while one is Smooth) */
  smooth?: boolean[]
  /** v46: Smooth blend on (SPEC v46 rules 17-22); absent = off */
  smoothBlend?: true
  /** v46: how round its corners are drawn, metres 0..ROUNDNESS_MAX; absent = ROUNDNESS_DEFAULT */
  roundness?: number
  /** the top */
  finish: FloorFinish
  /** a platform's height above its level's floor, 0..1.2 m; 0 = a flat floor as before v5; v13: down to -1.2 on the ground (sunken) */
  height: number
  /** a platform's sides */
  sideFinish: WallFinish
  /** v56 (save v36, SPEC v56 rule 2): a flat floor upstairs: its slab's edge and underside; absent = its level's (Level.slabEdge) */
  edge?: WallFinish
  /** v14: not drawn, though it still counts for joins, rooms, slabs and cuts; absent = shown */
  hidden?: true
  /** v14: drawn, but never selectable; absent = unlocked */
  locked?: true
  /** v48 (save v30, SPEC v48 rule 1): the follower that made it and keeps it in step with its source; absent = none */
  follower?: Id
}
/** A hole cut in an upper level's floor slab, so the level below shows through (a double-height space). */
export interface Void {
  id: Id
  /** never the ground: the level whose slab it cuts */
  levelId: Id
  /** at least 3 points, or v39 exactly 2 joined by two curved edges (a round void, SPEC v39 rule 1) */
  nodes: Vec2[]
  /** v39: one per edge (edge i runs nodes[i] → nodes[i+1]), as FloorShape.bulges; absent = all straight */
  bulges?: number[]
  /** a railing along every edge that does not run along a wall of the level */
  railing: boolean
  /** the railing's posts and rail; the glass stays clear */
  railingFinish: TrimFinish
  /** v55 (save v35, SPEC v55 rules 14 and 15): its railing's style, the wood of its handrail (`railingFinish` is the frame) and the colours a hand chose */
  railingStyle?: StairStyle
  railingRail?: TrimFinish
  railingPicked?: PickedColours
  /** v56 (save v36, SPEC v56 rule 3): its rim, the upright face inside it; absent = as the edge of the slab it is in */
  rim?: WallFinish
  /** v14: not drawn, though it still counts for joins, rooms, slabs and cuts; absent = shown */
  hidden?: true
  /** v14: drawn, but never selectable; absent = unlocked */
  locked?: true
}
/** v17: a small structure standing out of a pitched roof's face, with a front window and its own roof (SPEC v17 rule 12). */
export interface Dormer {
  id: Id
  /** the plan point of the front's middle, on the roof's face */
  at: Vec2
  /** metres across the front */
  width: number
  /** metres from the front's foot to its eave */
  frontHeight: number
  style: DormerStyle
  /** the dormer's own roof's pitch, degrees */
  pitchDeg: number
  windowStyle: WindowStyle
  panes: Panes
  /** the front's wall, and the cheeks' */
  finish: WallFinish
  /** the dormer's own roof */
  roofFinish: RoofFinish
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
  /** v46 (SPEC v46 rule 1): one per point, true = Smooth; absent = every point Sharp (written only while one is Smooth) */
  smooth?: boolean[]
  /** v46: Smooth blend on (SPEC v46 rules 17-20; flat roofs only, rule 7); absent = off */
  smoothBlend?: true
  /** v46: how round its corners are drawn, metres 0..ROUNDNESS_MAX; absent = ROUNDNESS_DEFAULT */
  roundness?: number
  style: RoofStyle
  /** gable: slope A, the side `-across` of the ridge (see gableFrame); cone: its pitch */
  pitchDeg: number
  /** gable: slope B, the side `+across`; the same as pitchDeg on a cone and until a slope is changed */
  pitchDegB: number
  ridgeAlongFirstEdge: boolean
  /**
   * One per edge, like bulges: overhangs[i] is how far edge i reaches past the outer face of the
   * walls under it (0 = flush), 0..1. A cone keeps them all equal.
   */
  overhangs: number[]
  /** metres above or below its level's wall tops where the roof sits, -1..1 */
  baseOffset: number
  /** flat only: the slab's thickness, 0.1..0.5 */
  slabThickness: number
  /** v15 shed only: the edge whose side is the high one (an index into nodes); absent = 0 */
  highEdge?: number
  /** v17: 'flat' = a ceiling at the walls' top under the pitched roof (SPEC v17 rule 5); absent = open, the room open to the underside */
  ceiling?: 'flat'
  /** v17: the ceiling's finish; absent = plaster */
  ceilingFinish?: WallFinish
  /** v17: rafters under the underside of a gable, shed or butterfly (SPEC v17 rule 6); absent = none */
  beams?: { spacing: number; size: number; finish: TrimFinish }
  /** v17 mansard: metres above the wall line where the steep lower slope breaks; absent = MANSARD_BREAK_DEFAULT */
  breakHeight?: number
  /** v17 mansard: the upper slope's pitch, degrees, ROOF_PITCH_MIN..ROOF_PITCH_MAX (the lower one is pitchDeg); absent = MANSARD_UPPER_DEFAULT */
  pitchDegUpper?: number
  /** v17: dormers standing out of the roof's faces (SPEC v17 rule 12); absent = none */
  dormers?: Dormer[]
  /** gable and cone: the slopes; flat: the top and underside */
  slopes: RoofFinish
  /** gable: the end walls; flat: the edge (fascia); cone: unused */
  ends: WallFinish
  /** v14: not drawn, though it still counts for joins, rooms, slabs and cuts; absent = shown */
  hidden?: true
  /** v14: drawn, but never selectable; absent = unlocked */
  locked?: true
  /** v48 (save v30, SPEC v48 rule 1): the follower that made it; absent = none */
  follower?: Id
}
/** v15: a railing's look: bars (posts and vertical bars under a top rail), glass (a clear panel), or solid (a low wall). */
/** v19: picket, slatted, panel and wire are fences (SPEC v19 rule 7), up to RAILING_FENCE_MAX */
/** v36 (save v22, SPEC v36 rule 14): a screen is a freestanding pattern on the line, up to SCREEN_MAX */
export type RailingKind = 'bars' | 'glass' | 'solid' | 'picket' | 'slatted' | 'panel' | 'wire' | 'screen'
/** v15: a railing placed along an open polyline on a level, as a column is placed: it stands on its level's floor. */
export interface Railing {
  id: Id
  levelId: Id
  /** at least 2 points, an open polyline */
  nodes: Vec2[]
  kind: RailingKind
  /** metres from its foot to its top, RAILING_MIN..RAILING_MAX */
  height: number
  finish: TrimFinish
  /** v55 (save v35, SPEC v55 rules 14 and 15): its style, the wood of its handrail (`finish` is the frame) and the colours a hand chose; absent = Plain */
  style?: StairStyle
  rail?: TrimFinish
  picked?: PickedColours
  /** v13: metres above its level's floor where it stands (on a platform); absent = 0 */
  base?: number
  /** v21 (save v16): the panel's glass (used only when kind is 'glass'); absent = DEFAULT_GLASS */
  glass?: Glass
  /** v36 (save v22, SPEC v36 rule 14): the screen's pattern layer (used only when kind is 'screen'); absent = none */
  facade?: Facade
  /** v14: not drawn, though it still counts for joins, rooms, slabs and cuts; absent = shown */
  hidden?: true
  /** v14: drawn, but never selectable; absent = unlocked */
  locked?: true
  /** v42 (save v26, SPEC v42 R6): the edge it was placed on with one click, which it follows; absent = none */
  along?: RailingAlong
  /** v48 (save v30, SPEC v48 rule 1): the follower (a following screen) that made it; absent = none */
  follower?: Id
}

/** v48 (SPEC v48 rule 14): a source kind and what it makes. */
export type FollowPair =
  | 'floor-floor'
  | 'wall-floor'
  | 'wall-roof'
  | 'wall-columns'
  | 'wall-facade'
  | 'floor-roof'
  | 'floor-columns'
  | 'floor-facade'
  | 'roof-columns'
  | 'roof-facade'
  // v49 (save v31, round 2 Q1): a room's roof, and a floor over it on the level above
  | 'room-roof'
  | 'room-floor'

/**
 * v49 (save v31, round 3 Q2): a wall of the room a follower follows, and the side of it the room lies on, read from the
 * way the room's boundary walks it (rooms facesOf).
 */
export interface RoomWall {
  id: Id
  side: Side
}

/** v48 (SPEC v48 rule 16): a wall pair's face and reach. */
interface WallFollow {
  /** the wall's face it stands out from */
  side: Side
  /** v48 round 2 Q1: along the wall's whole run of joined walls; absent = this wall */
  run?: true
}

/**
 * v48 (save v30, SPEC v48 rules 1 and 14): a part made from a wall, floor or roof (its `source`) that keeps following
 * it. Its parts carry its id (`follower`); the commit works them out again from the source (settleFollowers).
 */
export type Follower = { id: Id; source: Id } & (
  | { pair: 'floor-floor'; /** metres the edge is pulled in (negative: pushed out) */ inset: number }
  | ({ pair: 'wall-floor'; /** metres out from the face */ width: number } & WallFollow)
  | ({ pair: 'wall-roof'; /** metres out from the face */ depth: number; /** rule 16: Shed while it fits; absent = flat */ style?: 'shed' } & WallFollow)
  | ({ pair: 'wall-columns'; /** metres from the face to the columns' centres */ setOut: number; /** the most metres between two columns */ spacing: number } & WallFollow)
  | ({ pair: 'wall-facade'; /** metres from the face to the screen */ setOut: number } & WallFollow)
  | { pair: 'floor-roof'; /** rule 17: the style chosen, drawn while it fits the outline; absent = flat */ style?: RoofStyle }
  | { pair: 'floor-columns'; /** metres in from the edge */ setIn: number; spacing: number }
  | { pair: 'floor-facade'; setIn: number }
  | { pair: 'roof-columns'; setIn: number; spacing: number }
  | { pair: 'roof-facade'; /** metres the screen hangs down from the roof's underside */ depth: number }
  // v49: `source` is the level the room's walls stand on; `room` its walls, found again on every commit (roomLink.ts).
  | { pair: 'room-roof'; room: RoomWall[]; /** as a floor's roof: the style chosen, drawn while it fits; absent = flat */ style?: RoofStyle }
  | { pair: 'room-floor'; room: RoomWall[] }
)
/** v42 (SPEC v42 R6): a floor's (or platform's) or a flat roof's edge `edge`, from its node `edge` to the next. */
export interface RailingAlong {
  kind: 'floor' | 'roof'
  id: Id
  edge: number
}
/** v18: every catalogue kind (SPEC v18 rule 5); a saved kind not in this list still loads and is drawn as a plain box. */
export type FurnitureKind =
  | 'bed-single'
  | 'bed-double'
  | 'bed-queen'
  | 'bed-king'
  | 'bed-super-king'
  | 'bedside-table'
  | 'wardrobe'
  | 'desk'
  | 'desk-chair'
  | 'sofa-2'
  | 'sofa-3'
  | 'sofa-l'
  | 'armchair'
  | 'coffee-table'
  | 'tv-unit'
  | 'bookshelf'
  | 'dining-table-4'
  | 'dining-table-6'
  | 'dining-table-round'
  | 'dining-chair'
  | 'kitchen-run'
  | 'wall-cabinet'
  | 'tall-unit'
  | 'fridge'
  | 'island'
  | 'wc'
  | 'basin'
  | 'bath'
  | 'shower'
  | 'washing-machine'
  // v19: plants, the Outdoor group (SPEC v19 rule 8)
  | 'shrub'
  | 'small-tree'
  | 'tree'
  | 'planter'
  | 'hedge'
  // v21: light fixtures, the Lighting group (SPEC v21 21f, L1)
  | 'ceiling-light'
  | 'pendant'
  | 'wall-light'
  | 'floor-lamp'
  | 'table-lamp'
/** v52: the shapes a plant is grown in (SPEC v52 rule 2); which kinds may have which is furnitureKinds' `PLANT_SHAPES`. */
export type PlantShape = 'broad' | 'spreading' | 'column' | 'stems' | 'conifer' | 'palm' | 'loose' | 'flowering' | 'clipped' | 'grass'

/** v18: a sink or hob along a kitchen run, metres from its left end (SPEC v18 rule 5). */
export interface FurnitureMark {
  kind: 'sink' | 'hob'
  at: number
}
/** v18: one piece of furniture or a fixture: a w × d × h body standing on the floor under its centre (SPEC v18 rule 1). */
export interface Furniture {
  id: Id
  levelId: Id
  kind: FurnitureKind
  /** the plan centre of the body */
  at: Vec2
  /** degrees about the vertical, [0, 360) */
  rotationDeg: number
  /** v18: drawn mirrored left to right (handed pieces); absent = as built */
  mirrored?: true
  /** metres, FURNITURE_SIZE_MIN..FURNITURE_SIZE_MAX; sizes are stored on every piece, so a catalogue change never redraws an old house */
  width: number
  depth: number
  /** metres, FURNITURE_SIZE_MIN..FURNITURE_HEIGHT_MAX */
  height: number
  /** metres above the floor surface under its centre; absent = 0 */
  base?: number
  /** absent = the default of its room (furnitureKinds) */
  finish?: TrimFinish
  /** v14: not drawn; absent = shown */
  hidden?: true
  /** v14: drawn, but never selectable; absent = unlocked */
  locked?: true
  /** kitchen run only: its sink and hob */
  marks?: FurnitureMark[]
  /** v52: a plant only: the shape it is grown in; absent = its kind's first */
  shape?: PlantShape
  /** v52: a plant only: what it is grown from, a whole number under 2^32, set by New shape; absent = read from its id */
  seed?: number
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
  finish: TrimFinish
  /** v13: metres above its level's floor where it stands (on a platform); absent = 0 */
  base?: number
  /** v14: not drawn, though it still counts for joins, rooms, slabs and cuts; absent = shown */
  hidden?: true
  /** v14: drawn, but never selectable; absent = unlocked */
  locked?: true
  /** v48 (save v30, SPEC v48 rule 1): the follower (a row of columns) that made it; absent = none */
  follower?: Id
}
/**
 * The finish of an automatic (wall-enclosed) room. Rooms are derived, so it is pinned by a point:
 * it applies to whichever room of its level contains `at` (the smallest, when rooms nest).
 * When no room contains it, it is kept and ignored.
 */
export interface RoomFinish {
  id: Id
  levelId: Id
  at: Vec2
  floor: FloorFinish
  /** the underside of the slab above, and that slab's edge */
  ceiling: WallFinish
  /** v56 (save v36, SPEC v56 rule 2): the edge and underside of the slab the room stands on; absent = its level's (Level.slabEdge) */
  edge?: WallFinish
}

/**
 * v22 (save v17): a room's name. Rooms are derived, so it is pinned by a point as a RoomFinish is: it names whichever
 * room of its level contains `at` (the smallest, when rooms nest). When no room contains it, it is kept and not drawn.
 * Naming never creates or changes a RoomFinish.
 */
export interface RoomLabel {
  id: Id
  levelId: Id
  at: Vec2
  /** trimmed, 1 to 40 characters */
  name: string
}

export type FreeShapeKind = 'box' | 'cylinder' | 'wedge' | 'cone' | 'sphere' | 'prism'
/** a solid adds material; a cut carves it away from what it overlaps (SPEC v10) */
export type ShapeMode = 'solid' | 'cut'
/** metres, each 0.05..24 */
export interface ShapeSize {
  x: number
  y: number
  z: number
}
/** radians */
export interface ShapeTurn {
  yaw: number
  pitch: number
  roll: number
}
export interface ShapeAttach {
  wallId: Id
  /** metres from wall.a along the wall */
  offset: number
  side: Side
}
/** v50 (save v32): the drawn floor or roof the knife made a prism on (SPEC v50 rule 7) */
export interface ShapeHost {
  kind: 'floor' | 'roof'
  id: Id
}
/** v50: what a cut goes right through: the floor or roof it is in, or that and the flat ceiling under a roof's slope (rule 13) */
export type ShapeThrough = 'slab' | 'ceiling'
/** v50: how a prism stands on a roof's slope: square to it, or upright (SPEC v50 rule 12) */
export type ShapeLean = 'square' | 'upright'
export interface FreeShape {
  id: Id
  levelId: Id
  /** v16: the join this shape belongs to: members of one join draw as one solid (SPEC v16 rule 16); absent = not joined */
  join?: Id
  kind: FreeShapeKind
  mode: ShapeMode
  /** the footprint centre on the plan (for a prism: the outline centre on its wall face) */
  at: Vec2
  /** the bottom above the level floor (box-like shapes: the lowest point before tilting; prism: the outline's lowest point) */
  lift: number
  size: ShapeSize
  rotation: ShapeTurn
  /** a solid's look; a cut keeps it, unused */
  finish: WallFinish
  /** prism only: the outline in the face's own plane, metres, (x along the wall, z = up), centred on `at`/lift, at least 3 points, not self-crossing */
  outline?: Vec2[]
  /** set while attached to a wall; `at` and `rotation.yaw` then follow the wall (see shapePose) */
  attach?: ShapeAttach
  /**
   * v50: set while it belongs to a drawn floor or a roof: every commit keeps its place on that (shapes/hosted). Never
   * together with `attach`; absent on a room's floor, where it keeps its spot on the level.
   */
  host?: ShapeHost
  /** v50: a cut that goes right through its `host`, however thick that becomes; absent = as deep as its size says */
  through?: ShapeThrough
  /** v50: how it stands on a slope, where that was changed on its card; absent = as it does there of itself (shapes/flat usualLean) */
  lean?: ShapeLean
  /**
   * v50: a prism only: the radius of the curved wall's face it is wrapped on, metres, over 0 where that bows out and under
   * 0 where it is hollow (shapes/bend). Written from its wall as `at` is, and kept when it is let go of; absent = flat
   */
  bend?: number
  /**
   * v50: a prism only: how far up the slope from its middle the tip of the cone roof is that it is wrapped round, metres
   * (shapes/cone). Written from its roof as `at` is, and kept when it is let go of; such a prism always stands upright
   */
  tip?: number
  /** v50: a hole through a roof left without glass (SPEC v50 rule 15); absent = glazed. `glass` and `unit` are its glass and that's thickness, absent = clear and double */
  open?: true
  glass?: Glass
  unit?: GlassUnit
  /**
   * v56 (save v36, SPEC v56 rule 3): a cut only: the rims of the holes it makes in slabs, one for each slab it goes through: by
   * how many levels that slab's stands over its own (0 = the slab it stands on), so that a copy on another level keeps
   * them; absent = as the edge of the slab
   */
  rims?: Record<string, WallFinish>
  /** v14: not drawn, though it still counts for joins, rooms, slabs and cuts; absent = shown */
  hidden?: true
  /** v14: drawn, but never selectable; absent = unlocked */
  locked?: true
}

/** v12: one member of a repeat, by kind and id (walls bring their openings, as groups do). */
export interface RepeatMember {
  kind: 'wall' | 'opening' | 'floor' | 'roof' | 'column' | 'stair' | 'void' | 'shape' | 'railing' | 'furniture' // v18: furniture
  id: Id
}
/** v12: metres on the plan (x, z) and up (y). */
export interface Step3 {
  x: number
  y: number
  z: number
}
/**
 * v12: a live repeat. Its members stay ordinary objects of the house; the copies are not stored, they are
 * worked out from the members whenever the house is shown (core/view). An object is in at most one repeat.
 */
export interface Repeat {
  id: Id
  members: RepeatMember[]
  /** the step from one copy to the next along the first direction */
  along: Step3
  /** how many along the first direction, the members included; at least 1 */
  count: number
  /** a grid: the step and count in the second direction; absent = one row */
  across?: Step3
  acrossCount?: number
  /** v14: every member and copy not drawn; absent = shown */
  hidden?: true
  /** v14: no member or copy selectable (SPEC v14 Q21); absent = unlocked */
  locked?: true
}

/** v21 (save v16): the house's site. Latitude in degrees, -66..66; north is the compass bearing of true north, in degrees [0, 360), clockwise from plan -z (screen-up in Plan). */
export interface Site {
  latitude: number
  north: number
  /** v23 (save v18): the street around the lot (SPEC v23 X1); absent = the lot stands alone, as before */
  context?: StreetContext
}

/** v53: the kind of street the neighbours stand on, one for the whole of it */
export type StreetStyle = 'suburb' | 'dutch' | 'japanese' | 'village'

/** v23: a lot side as seen in Plan: top = -z, right = +x, bottom = +z, left = -x. Never compass names (the site has a north). */
export type StreetSide = 'top' | 'right' | 'bottom' | 'left'

/** v23 (save v18): the few numbers the street is derived from (features/site/street); nothing of it is stored as geometry. */
export interface StreetContext {
  /** one or two distinct sides; two adjacent sides make a corner, two opposite a through lot */
  streets: StreetSide[]
  /** an integer 0..2^31-1 the neighbours are drawn from */
  seed: number
  /** the TRUE COMPASS bearing the wind comes FROM, degrees [0, 360); turned onto the plan by the site's north */
  wind: number
  /** v45 (save v27), v53 (save v34): the kind of street; absent = the suburb (core/streetStyle) */
  style?: StreetStyle
  /** v47 (save v29, SPEC v47 rule 1): the street's asphalt and plain concrete hex-tiled; absent = on */
  hex?: false
}

/** v19: the lot, metres, centred on 0: x in [-w/2, w/2], z in [-d/2, d/2]; each side LOT_MIN..LOT_MAX */
export interface Lot {
  w: number
  d: number
}

export interface HouseDoc {
  version: 36 // v18: furniture; v19: the lot; v21: glass, the site; v22: room names; v23: the street context; v24: glass blocks, glass floors, hanging walls; v25: fixed glass, stair going; v34: glass thickness; v36: pattern facades, screens; v38: wraps round corners; v39: curved voids; v40: catalog textures; v42 (save v26): railings linked to an edge; v45 (save v27): the street's style; v46 (save v28): Smooth points, Smooth blend, Roundness; v47 (save v29): hex tiling; v48 (save v30): followers; v49 (save v31): roofs and floors that follow a room; v50 (save v32): shapes on floors and roofs; v52 (save v33): plants' shapes and seeds; v53 (save v34): the four kinds of street; v55 (save v35): landings and styles of stairs and railings; v56 (save v36): the edges of single slabs and the rims of single holes
  /** ground first; never empty, and levels[0].id is GROUND_LEVEL_ID */
  levels: Level[]
  walls: Record<Id, Wall>
  openings: Record<Id, Opening>
  floors: Record<Id, FloorShape>
  roofs: Record<Id, RoofShape>
  columns: Record<Id, Column>
  stairs: Record<Id, Stair>
  voids: Record<Id, Void>
  rooms: Record<Id, RoomFinish>
  /** v22 (save v17): room names, each pinned by a point */
  roomLabels: Record<Id, RoomLabel>
  /** free shapes (SPEC v10): solids and cuts */
  shapes: Record<Id, FreeShape>
  /** v12: live repeats of other objects */
  repeats: Record<Id, Repeat>
  /** v15: placed railings */
  railings: Record<Id, Railing>
  /** v18: furniture and fixtures */
  furniture: Record<Id, Furniture>
  /** the custom colours last used, newest first, at most 8 ('#rrggbb') */
  customColors: string[]
  /** v19 (save v15): the lot's size; absent in older saves = 24 × 24 */
  lot: Lot
  /** v21 (save v16): the site; absent in a file when it is DEFAULT_SITE */
  site: Site
  /** v48 (save v30, SPEC v48 rule 1): parts that follow a wall, floor or roof; absent = none */
  followers?: Record<Id, Follower>
}

export type ToolId = 'select' | 'wall' | 'room' | 'opening' | 'floor' | 'roof' | 'paint' | 'column' | 'stair' | 'shape' | 'measure' | 'railing' | 'furniture' | 'site' // v15: railing; v18: furniture; v19: site
/** v14: how the house is looked at. Orbit and Plan edit; Elevation and Walk only look (in View mode). Not saved. */
export type CameraMode = 'orbit' | 'plan' | 'elevation' | 'walk'
/** up: all shown; roofOff: roofs hidden; cutaway: near walls of the active level low; down: active level's walls low */
export type CutawayMode = 'up' | 'roofOff' | 'cutaway' | 'down'
export type ShapeKind = 'floor' | 'roof' | 'void'
export type SelectionKind = 'wall' | 'opening' | 'floor' | 'roof' | 'column' | 'stair' | 'void' | 'room' | 'shape' | 'repeat' | 'railing' | 'furniture' // v15: railing; v18: furniture
/** what the floor tool draws: a floor (or platform), or a void in the active level's slab */
/** v49 (round 2 Q3): Room floors this level over a room of the level below. */
export type FloorMode = 'floor' | 'room' | 'void'
/** v39 (SPEC v39 rule 10): how the Void mode draws: by clicked points, or a circle by its centre and a point on it */
export type VoidShape = 'points' | 'circle'
/**
 * A room is selected by a point, since its RoomFinish may not exist yet: `id` names the RoomFinish
 * pinned in that room, or the id a first edit gives a new one (pinned at `at` on `levelId`).
 */
export interface RoomSelection {
  kind: 'room'
  id: Id
  levelId: Id
  at: Vec2
}
export type Selection = { kind: Exclude<SelectionKind, 'room'>; id: Id } | RoomSelection
export interface HoveredNode {
  kind: ShapeKind
  id: Id
  index: number
}

export interface ToolDef {
  id: ToolId
  label: string
  /** '1'..'9', then '0' for the tenth */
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
