import type {
  ColumnSection,
  Glass,
  GlassPattern,
  GlassTint,
  GlassUnitKind,
  Site,
  CutawayMode,
  DormerStyle,
  FloorFinishKind,
  FreeShapeKind,
  CellPartKind,
  FacadeDriverKind,
  FacadeEase,
  FacadeKind,
  FacadeMaterialKind,
  FacadeRuleProperty,
  OpeningFill,
  OpeningPreset,
  OpeningShape,
  OpeningSpec,
  RoofStyle,
  ShapeMode,
  ToolId,
  PaletteColor,
  RoofFinishKind,
  StairFinishKind,
  TrimFinishKind,
  WallFinishKind,
  WindowStyle,
} from './types'

// World, in metres. v19: the lot's size is the doc's (`HouseDoc.lot`, read through core/lot): each side LOT_MIN..LOT_MAX,
// centred on 0. A new house, and every save before v15, has LOT_DEFAULT × LOT_DEFAULT.
export const LOT_MIN = 10
export const LOT_MAX = 60
export const LOT_DEFAULT = 24
/** the Lot card's steppers */
export const LOT_STEP = 0.5
/** the depth of the lot's block of earth */
export const LOT_DEPTH = 1.2

/** a new level's height, and every level's before v4 */
export const WALL_HEIGHT = 3
export const GROUND_LEVEL_ID = 'ground'
export const MAX_LEVELS = 4
export const LEVEL_HEIGHT_MIN = 2.4
export const LEVEL_HEIGHT_MAX = 4
export const LEVEL_HEIGHT_STEP = 0.1
/** an upper level's floor slab: it fills the 0.2 m below the level's base, resting on the wall tops below */
export const SLAB_THICKNESS = 0.2
/** a tall wall's height steps in the wall card */
export const WALL_HEIGHT_STEP = 0.1

/** v5 platforms: a floor's height above its level's floor */
export const PLATFORM_HEIGHT_MAX = 1.2
/** v13: how far a drawn floor on the ground may sink below the ground */
export const SUNKEN_DEPTH_MAX = 1.2
/** v13: the least a level may start above the level below it */
export const LEVEL_GAP_MIN = 0.5
export const PLATFORM_HEIGHT_STEP = 0.05
/** v5 void railings */
export const RAILING_HEIGHT = 1
/** v15: a railing's height, metres from its foot to its top: 0.3..1.5; RAILING_HEIGHT is the default */
export const RAILING_MIN = 0.3
export const RAILING_MAX = 1.5
/** v19: a fence kind's height stops here instead (SPEC v19 rule 7); see railingMax */
export const RAILING_FENCE_MAX = 1.8
/** v36 (SPEC v36 rule 14): a freestanding screen's height stops here instead */
export const SCREEN_MAX = 6
/** v15: a stair's handrail, metres over the line of its treads' nosings */
export const HANDRAIL_HEIGHT = 0.9
/** v15: the clear gap between a bars railing's vertical bars */
export const RAILING_POST_GAP = 0.12
/**
 * 2026-12-18: where a railing's line turns by more than this at a node, the node is a corner and has its own post; v38
 * (SPEC v38 rule 5): a screen's line is cut into stretches there. A curve is stored as pieces that turn by 3° at most
 * (walls/arc.ts), so its points never count.
 */
export const RAILING_CORNER_TURN = (10 * Math.PI) / 180
/** v15: a solid railing's body, centred on its line */
export const PARAPET_THICKNESS = 0.15
/** v15: a glass railing's panel */
export const GLASS_RAIL_THICKNESS = 0.02
/** v18: a piece's width and depth, metres (SPEC v18 rule 2); its height stops at FURNITURE_HEIGHT_MAX */
export const FURNITURE_SIZE_MIN = 0.05
export const FURNITURE_SIZE_MAX = 6
export const FURNITURE_HEIGHT_MAX = 3
/** v19: a tree's height stops here instead (SPEC v19 rule 8); see furnitureHeightMax */
export const TREE_HEIGHT_MAX = 8
/** v18: how far a piece's back or side reaches for a wall face (SPEC v18 rule 7) */
export const FURNITURE_SNAP = 0.3
/** v18: bodies this close are touching, not clashing (SPEC v18 rule 10) */
export const FURNITURE_CONTACT = 0.01

/** v12: a repeat's counts each way, and all its copies together (members included) */
export const REPEAT_COUNT_MAX = 1000
export const REPEAT_TOTAL_MAX = 5000

/** v12: 0.6..2.0 (0.9..1.2 before) */
export const STAIR_WIDTH_MIN = 0.6
export const STAIR_WIDTH_MAX = 2
export const STAIR_WIDTH_DEFAULT = 1
export const STAIR_WIDTH_STEP = 0.05
/** v12: below this a stair is still placed, but its card warns it is tight for a home */
export const STAIR_WIDTH_COMFORT = 0.9
/** v12: a spiral stair's post, and the turn of each of its treads */
export const STAIR_POST_RADIUS = 0.1
export const STAIR_SPIRAL_STEP = Math.PI / 6
/** the tallest one step may be; a stair has ceil(height / this) risers */
export const STAIR_MAX_RISE = 0.18
export const STAIR_TREAD = 0.28
/** v25 (save v20, SPEC V20): a stair's going (tread depth) is kept between these, in steps of STAIR_GOING_STEP */
export const STAIR_GOING_MIN = 0.23
export const STAIR_GOING_MAX = 0.3
export const STAIR_GOING_STEP = 0.01
/** v25 (SPEC V20): rise and going together stay at or under this, so the largest rise is (this - going) / 2 */
export const STAIR_STEP_RULE = 0.64
/** v25 (SPEC V11): the clear depth a stair's foot and top must have, else a warning */
export const STAIR_END_CLEAR = 0.6
/** v13: the least a stair may climb (one step) */
export const STAIR_CLIMB_MIN = 0.15
/** v55 (SPEC v55 rule 1): what lies between the two flights of a half turn, metres */
export const STAIR_WELL = 0.1
export const WALL_THICKNESS = 0.15
/** height of a wall dropped by the cutaway */
export const WALL_CUT_HEIGHT = 0.3

// v14 camera modes and the walker (SPEC v14 rule 4).
/** Plan view: the active level's walls are cut this far above their own bottom */
export const PLAN_CUT_HEIGHT = 1.2
/** Plan view: the flat fill on the cut top of each wall */
export const PLAN_SECTION_COLOR = '#2e2b28'
/** Walk: the walker's eyes above its feet */
export const EYE_HEIGHT = 1.6
/** Walk: the walker's body is a column this wide (radius) that walls, columns and solids stop */
export const WALKER_RADIUS = 0.25
/** Walk: metres per second walking, and with Shift held */
export const WALK_SPEED = 1.4
export const RUN_SPEED = 3
/** Walk: the highest step the walker takes without stopping; a door's sill must be no higher */
export const STEP_UP = 0.3
/** Walk: the body's height, for doorways and walls that start above the floor */
export const WALKER_HEIGHT = 1.8
/** v24 (SPEC H3): a wall whose bottom is this far above a level's floor hangs over it; the walker passes under it */
export const HANG_HEIGHT = WALKER_HEIGHT

/** Heights that keep flat things from z-fighting, lowest first. */
export const GRID_Y = 0.005
export const AUTO_FLOOR_Y = 0.01
export const FLOOR_Y = 0.02

/** the grid steps a session starts with; the grid button picks others (SPEC v9 Q15) */
export const WALL_GRID_STEP = 1
export const SHAPE_GRID_STEP = 0.5
export const WALL_GRID_SIZES = [0.25, 0.5, 1] as const
export const SHAPE_GRID_SIZES = [0.1, 0.25, 0.5] as const
export const SNAP_RADIUS = 0.3
export const OPENING_SNAP_STEP = 0.25
/** an opening's span stays this far from both wall ends */
export const OPENING_END_MARGIN = 0.1

export const OPENING_PRESETS_LIST: readonly OpeningPreset[] = ['door', 'doubleDoor', 'windowSmall', 'windowTall', 'glassWall']
const ONE_PANE = { across: 1, down: 1 }
/** What each preset places. The first four are v1's fixed kinds, so a v1 save migrates to exactly these. */
export const OPENING_PRESETS: Record<OpeningPreset, OpeningSpec> = {
  door: {
    width: 0.9,
    height: 2.1,
    sill: 0,
    fill: 'door',
    style: 'classic',
    panes: ONE_PANE,
  },
  doubleDoor: {
    width: 1.6,
    height: 2.1,
    sill: 0,
    fill: 'doubleDoor',
    style: 'classic',
    panes: ONE_PANE,
  },
  windowSmall: {
    width: 0.8,
    height: 0.8,
    sill: 1.2,
    fill: 'glass',
    style: 'classic',
    panes: ONE_PANE,
  },
  // v1's tall window had one cross bar at half height: two panes down.
  windowTall: {
    width: 0.8,
    height: 1.6,
    sill: 0.6,
    fill: 'glass',
    style: 'classic',
    panes: { across: 1, down: 2 },
  },
  // v7: a wall of glass. Its height is the wall's own top where it is placed (fitToWall); 2.6 is for when there is no wall.
  glassWall: {
    width: 3,
    height: 2.6,
    sill: 0,
    fill: 'glass',
    style: 'modern',
    panes: { across: 3, down: 1 },
  },
}
export const OPENING_FILLS: readonly OpeningFill[] = ['none', 'door', 'doubleDoor', 'glass']
export const WINDOW_STYLES: readonly WindowStyle[] = ['classic', 'modern']
/** sizes snap to this while resizing */
export const OPENING_SIZE_STEP = 0.1
export const OPENING_MIN_SIZE = 0.3
export const DOOR_MIN_HEIGHT = 1.9
/** v56 (SPEC v56 rule 17): as tall as the tallest storey (LEVEL_HEIGHT_MAX); taller, one leaf looks like a plank */
export const DOOR_MAX_HEIGHT = 4
/** the tallest a window or a hole becomes when it is made a door */
export const NEW_DOOR_MAX_HEIGHT = 2.6
/** v16: an opening's outline: rect (as before), arch, or round (a circle) */
export const OPENING_SHAPES: readonly OpeningShape[] = ['rect', 'arch', 'round']
/** v16: an arch's rise is at least this, metres (a flat head would be a lintel) */
export const ARCH_RISE_MIN = 0.05
/** v16: a round opening's diameter, metres */
export const ROUND_MIN = 0.2
export const ROUND_MAX = 3
/**
 * v44 (SPEC v44 "carry on"): two walls meeting end to end whose directions agree within this many degrees carry on, so an
 * opening may run on across their joint; a sharper meeting is a corner
 */
export const CARRY_ON_TURN = 1
/**
 * v16: a corner window's inside angle between its two walls, degrees; outside this range no corner counts. v44 (SPEC v44
 * F6): up to just under straight, the maximum itself left out (there the walls carry on).
 */
export const CORNER_ANGLE_MIN = 60
export const CORNER_ANGLE_MAX = 180 - CARRY_ON_TURN
/** v44 (SPEC v44 rule 14): how near a corner end a span's end snaps onto it, metres */
export const CORNER_SNAP = 0.2
/** v16: the facade layer's kinds, and its limits in metres (spacing's least is size + overSize) */
export const FACADE_KINDS: readonly FacadeKind[] = ['louvreV', 'louvreH', 'screen', 'boards', 'pattern'] // v36: pattern, from save v22
export const FACADE = {
  /** the air between the face and the layer's back; v36: up to 1 m (presets set 0.3 for screens and slats) */
  gap: { min: 0, max: 1, default: 0.05 },
  /** each member's depth out from the wall */
  depth: { min: 0.02, max: 0.4, default: 0.1 },
  /** each member's width, or a screen's thickness */
  size: { min: 0.02, max: 0.3, default: 0.05 },
  /** centre to centre, or a screen's hole pitch; never less than size + overSize */
  spacing: { max: 1, default: 0.15, overSize: 0.01 },
} as const
/** v16: the clear space a facade layer keeps around each opening's bounding box, metres (v36: a pattern's too) */
export const FACADE_CLEAR = 0.05
/** v36 (SPEC v36 rule 2): a pattern's cell holds at most this many parts */
export const CELL_PARTS_MAX = 24
/** v36 (SPEC v36 rule 3): a face's or a screen's layout stops adding copies here */
export const PATTERN_COPIES_MAX = 20000
/** v36 (SPEC v36 rule 7): at most this many cut copies are drawn on a face; past it the rest are dropped (the card says so) */
export const PATTERN_CUT_MAX = 2000
/** v36 (SPEC v36 rule 2): the kinds a pattern's parts, materials, rules, eases and drivers may have */
export const CELL_PART_KINDS: readonly CellPartKind[] = ['box', 'wedge', 'cylinder', 'prism', 'panel', 'mesh']
export const FACADE_MATERIAL_KINDS: readonly FacadeMaterialKind[] = ['brick', 'terracotta', 'corten', 'aluminium', 'timber', 'grc', 'concrete', 'painted', 'glass']
export const FACADE_RULE_PROPERTIES: readonly FacadeRuleProperty[] = ['push', 'turn', 'tilt', 'size', 'omit', 'shade', 'open']
export const FACADE_EASES: readonly FacadeEase[] = ['linear', 'in', 'out', 'inOut', 'step']
export const FACADE_DRIVER_KINDS: readonly FacadeDriverKind[] = ['constant', 'wave', 'point', 'curve', 'noise', 'height', 'openings', 'image']
/**
 * v36 (SPEC v36 rule 3): a pattern's limits and defaults, metres and degrees. A part's centre and a prism outline's
 * points are held within partOffset of the cell's centre (parts may stick out of the cell, not without end).
 */
export const FACADE_PATTERN = {
  cellW: { min: 0.02, max: 3 },
  cellH: { min: 0.02, max: 3 },
  cellD: { min: 0.005, max: 1 },
  partSize: { min: 0.005, max: 3 },
  partOffset: { min: -3, max: 3 },
  joint: { min: 0, max: 0.5, default: 0 },
  count: { min: 1, max: 400, default: 10 },
  /** rowOffset and colOffset, fractions of a pitch */
  stagger: { min: 0, max: 1 },
  offset: { min: -10, max: 10, default: 0 },
  /** each rule's min and max, by property (omit's are unused) */
  rule: {
    push: { min: -1, max: 1 },
    turn: { min: -90, max: 90 },
    tilt: { min: -90, max: 90 },
    size: { min: 0.1, max: 3 },
    shade: { min: -1, max: 1 },
    open: { min: 0, max: 0.8 },
    omit: { min: 0, max: 1 },
  },
  waveLength: { min: 0.1, max: 100, default: 6 },
  radius: { min: 0.05, max: 100, default: 1 },
  noiseScale: { min: 0.05, max: 100, default: 1 },
  /** a noise seed is a whole number in this range */
  seed: { min: -2147483648, max: 2147483647 },
  /** an image driver's picture, pixels a side */
  image: { min: 1, max: 64 },
  /** a perforated panel's hole pitch and open ratio */
  holePitch: { min: 0.005, max: 1, default: 0.05 },
  holeOpen: { min: 0, max: 0.8, default: 0.3 },
  /** a mesh part's open ratio, fixed */
  meshOpen: 0.5,
} as const
/** v21 (save v16): a pane grid of up to 12 across and 6 down, so a glass wall can carry a mullion grid */
export const PANES_ACROSS_MAX = 12
export const PANES_DOWN_MAX = 6
/** v21 (SPEC v21 rule P1): the narrowest pane drawn, metres; a window draws only the panes of this width that fit */
export const PANE_MIN_WIDTH = 0.07

/** v21 (save v16): glass in an opening or a railing (SPEC v21 rule 3); a save with none reads as DEFAULT_GLASS */
export const GLASS_PATTERNS: readonly GlassPattern[] = ['none', 'ribs', 'blocks', 'hammered']
export const GLASS_TINTS: readonly GlassTint[] = ['clear', 'grey', 'bronze', 'green', 'blue']
/** v34 (save v21, SPEC v34 rule 2): the glass thicknesses an opening may have, thinnest preset first */
export const GLASS_UNIT_KINDS: readonly GlassUnitKind[] = ['thin', 'single', 'laminated', 'double', 'triple', 'block', 'custom']
/** v34: a custom glass unit's thickness, whole millimetres */
export const GLASS_UNIT_MM_MIN = 4
export const GLASS_UNIT_MM_MAX = 100
/** metres: a rib's width or a block's size */
export const GLASS_SIZE_MIN = 0.005
export const GLASS_SIZE_MAX = 0.4
/** v24 (save v19, SPEC v24 G1): a glass block's width and height, and its joint, metres */
export const GLASS_BLOCK_MIN = 0.02
export const GLASS_BLOCK_MAX = 0.4
export const GLASS_JOINT_MAX = 0.02
export const DEFAULT_GLASS: Glass = { pattern: 'none', size: 0.03, tint: 'clear', roughness: 0 }

/** v21 (save v16): the site's latitude is held to ±LATITUDE_MAX degrees */
export const LATITUDE_MAX = 66
/** v21: a placeholder; the user's own latitude is on their end list */
export const DEFAULT_SITE: Site = { latitude: 35, north: 0 }

export const PALETTE_COLORS: readonly PaletteColor[] = [
  'chalk',
  'linen',
  'sand',
  'ochre',
  'terracotta',
  'clay',
  'rose',
  'olive',
  'sage',
  'forest',
  'teal',
  'sky',
  'stone',
  'slate',
  'charcoal',
  'ink',
]
/** v1–v5's six keep their values; the other ten were shown to the user on 2026-12-06 */
export const PALETTE_HEX: Record<PaletteColor, string> = {
  chalk: '#f3efe6',
  linen: '#e9e0cf',
  sand: '#e3cfa8',
  ochre: '#d1a54e',
  terracotta: '#b8613f',
  clay: '#c08d76',
  rose: '#d4a3a0',
  olive: '#8a8a4e',
  sage: '#9db08c',
  forest: '#4f6b4a',
  teal: '#4e8580',
  sky: '#9cbcd0',
  stone: '#a8a397',
  slate: '#75858f',
  charcoal: '#4a4643',
  ink: '#363a45',
}
/** the house keeps at most this many recent custom colours */
export const CUSTOM_COLORS_MAX = 8

export const WALL_FINISH_KINDS: readonly WallFinishKind[] = ['plaster', 'brick', 'wood', 'stone', 'concrete']
export const FLOOR_FINISH_KINDS: readonly FloorFinishKind[] = [
  'oak',
  'tile',
  'stone',
  'concrete',
  'carpet',
  'herringbone',
]
/** v19: the ground finishes (SPEC v19 rule 5), listed under their own heading in the Floor tool */
export const GROUND_FINISH_KINDS: readonly FloorFinishKind[] = ['lawn', 'gravel', 'paving', 'deck', 'water']
/** every floor kind a save may name */
export const ALL_FLOOR_FINISH_KINDS: readonly FloorFinishKind[] = [...FLOOR_FINISH_KINDS, ...GROUND_FINISH_KINDS]
/** v24 (save v19, SPEC v24 F1): finishes only a drawn floor may take; not in the Floor tool's tiles (v24d adds them), and never a room's */
export const GLASS_FLOOR_KINDS: readonly FloorFinishKind[] = ['glass']
export const ROOF_FINISH_KINDS: readonly RoofFinishKind[] = ['shingle', 'metal', 'clayTile', 'membrane']
export const TRIM_FINISH_KINDS: readonly TrimFinishKind[] = ['painted', 'wood', 'metal']
export const STAIR_FINISH_KINDS: readonly StairFinishKind[] = ['wood', 'concrete', 'metal']
/** a lower band's height: metres from the wall's own floor */
export const BAND_MIN = 0.3
export const BAND_MAX = 2
export const BAND_STEP = 0.1
export const BAND_DEFAULT = 1

export const ROOF_STYLES: readonly RoofStyle[] = ['flat', 'gable', 'cone', 'hip', 'shed', 'butterfly', 'mansard'] // v15: the last three from v11; v17: mansard from v13
/** v56 (SPEC v56 rule 17): lower, a ridge can hardly be made out; that is the flat roof */
export const ROOF_PITCH_MIN = 5
export const ROOF_PITCH_MAX = 60
export const ROOF_PITCH_DEFAULT = 35
/** the overhang a new roof gets, from the outer wall face (v1–v3 roofs had 0.3 from the wall centre line) */
export const ROOF_OVERHANG = 0.3
/** v56 (SPEC v56 rule 17) */
export const ROOF_OVERHANG_MAX = 2
/** baseOffset limits, metres either side of the wall tops */
export const ROOF_BASE_OFFSET_MAX = 1
export const ROOF_SLAB_DEFAULT = 0.2
export const ROOF_SLAB_MIN = 0.1
export const ROOF_SLAB_MAX = 0.5
/**
 * The highest a railing's base may be above its level's floor: the top of the highest roof the level can have (its
 * wall tops, raised by the largest baseOffset, plus the thickest flat slab), so a parapet on a flat roof loads.
 */
export const RAILING_BASE_MAX = (levelHeight: number): number => levelHeight + ROOF_BASE_OFFSET_MAX + ROOF_SLAB_MAX
// v17: inside the rooms, low walls, mansards and dormers (SPEC v17 rules 1–12). Lengths in metres.
/** a low wall's top is at least this above its floor (rule 8) */
export const LOW_WALL_MIN = 0.3
/** a wall lower than this is not a wall for "Railing on free edges" (rule 10) */
export const LOW_WALL_RAILING = 0.9
/** beams under a pitched roof's underside: centre to centre, and the rafter's width (its depth is twice it) (rule 6) */
export const BEAM_SPACING_MIN = 0.3
export const BEAM_SPACING_MAX = 2
export const BEAM_SPACING_DEFAULT = 0.6
export const BEAM_SIZE_MIN = 0.04
export const BEAM_SIZE_MAX = 0.3
export const BEAM_SIZE_DEFAULT = 0.08
/** a mansard: the steep lower slope's pitch, the shallow upper one's, and the break's height above the wall line (rule 11) */
export const MANSARD_PITCH_MAX = 75
export const MANSARD_LOWER_DEFAULT = 70
export const MANSARD_UPPER_DEFAULT = 20
export const MANSARD_BREAK_MIN = 0.3
export const MANSARD_BREAK_MAX = 6
export const MANSARD_BREAK_DEFAULT = 1.8
/** a mansard's overhang is at most this, so the steep slope stays under the break (rule 11) */
export const MANSARD_OVERHANG_MAX = 0.1
/** a dormer's front width, and its front's height from the foot to the eave (rule 12) */
export const DORMER_WIDTH_MIN = 0.6
export const DORMER_WIDTH_MAX = 4
export const DORMER_WIDTH_DEFAULT = 1.4
export const DORMER_FRONT_MIN = 0.6
export const DORMER_FRONT_MAX = 3
export const DORMER_FRONT_DEFAULT = 1.3
/** A dormer's own roof may be shallower than a main roof: a low shed dormer runs back at 5–14° (orchestrator, 2026-12-13). */
export const DORMER_PITCH_MIN = 5
export const DORMER_STYLES: readonly DormerStyle[] = ['gable', 'shed']

export const COLUMN_SECTIONS: readonly ColumnSection[] = ['square', 'round']
export const COLUMN_WIDTH_DEFAULT = 0.2
export const COLUMN_WIDTH_MIN = 0.1
export const COLUMN_WIDTH_MAX = 0.6
export const COLUMN_HEIGHT_MIN = 0.5
export const COLUMN_HEIGHT_MAX = 6

/** hotkeys are the 1-based position in this list, the tenth being 0 */
export const TOOL_IDS: readonly ToolId[] = ['select', 'wall', 'room', 'opening', 'floor', 'roof', 'paint', 'column', 'stair', 'shape']

/** free shapes (SPEC v10) */
export const FREE_SHAPE_KINDS: readonly FreeShapeKind[] = ['box', 'cylinder', 'wedge', 'cone', 'sphere', 'prism']
export const SHAPE_MODES: readonly ShapeMode[] = ['solid', 'cut']
/** every size of a shape, in metres */
export const SHAPE_SIZE_MIN = 0.05
export const SHAPE_SIZE_MAX = 24
/** focus blur strength (DepthOfField bokehScale): slider range, step and default (SPEC v8.1 Q1) */
export const BLUR_MIN = 0.5
export const BLUR_MAX = 7
export const BLUR_STEP = 0.5
export const BLUR_DEFAULT = 3.5

export const CUTAWAY_MODES: readonly CutawayMode[] = ['up', 'roofOff', 'cutaway', 'down']

/** the one accent: active tool, selection highlight, primary button */
export const COLOR_POP = '#d2693c'
/** every handle at rest (SPEC v9 Q3); it turns COLOR_POP while hovered or held */
export const HANDLE_COLOR = '#fbf7ee'
export const COLOR_INVALID = '#e5484d'
export const INVALID_OPACITY = 0.5

export const HISTORY_LIMIT = 200
export const MIN_SHAPE_NODES = 3

export const STORAGE_KEY = 'house-builder:doc'
/** where the first saved house that could not be read is kept, so the next autosave cannot lose it */
export const UNREADABLE_STORAGE_KEY = 'house-builder:doc-unreadable'
export const AUTOSAVE_DELAY_MS = 300
export const TOAST_MS = 2500
/** a toast with a button (e.g. Undo) stays long enough to reach it */
export const TOAST_ACTION_MS = 8000

/** closer than this, in metres, counts as on a line or at a point (SPEC v11 Q6); v46: a corner this near a wall stays square */
export const ON_WALL = 0.01

/** v46 (SPEC v46 rule 1): a part's Roundness, metres: at most, and when none is stored */
export const ROUNDNESS_MAX = 3
export const ROUNDNESS_DEFAULT = 0.5
/** v46 (SPEC v46 rule 17): the Roundness stepper's step, metres */
export const ROUNDNESS_STEP = 0.05
/** v46 (SPEC v46 rule 26): once rounding a dragged floor's group takes longer than this in one go, milliseconds, the drag stops rounding until it is let go */
export const BLEND_LIVE_MS = 5
