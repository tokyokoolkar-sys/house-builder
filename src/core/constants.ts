import type { CutawayMode, FloorMaterial, OpeningKind, RoofStyle, ToolId, WallColor } from './types'

// World, in metres. The lot spans x and z in [-LOT_HALF, LOT_HALF].
export const LOT_SIZE = 24
export const LOT_HALF = LOT_SIZE / 2
export const LOT_DEPTH = 1.2

export const WALL_HEIGHT = 3
export const WALL_THICKNESS = 0.15
/** height of a wall dropped by the cutaway */
export const WALL_CUT_HEIGHT = 0.3

/** Heights that keep flat things from z-fighting, lowest first. */
export const GRID_Y = 0.005
export const AUTO_FLOOR_Y = 0.01
export const FLOOR_Y = 0.02

export const WALL_GRID_STEP = 1
export const SHAPE_GRID_STEP = 0.5
export const SNAP_RADIUS = 0.3
export const OPENING_SNAP_STEP = 0.25
/** an opening's span stays this far from both wall ends */
export const OPENING_END_MARGIN = 0.15

export const OPENING_KINDS: readonly OpeningKind[] = ['door', 'doubleDoor', 'windowSmall', 'windowTall']
export const OPENING_SIZES: Record<OpeningKind, { width: number; height: number; sill: number }> = {
  door: { width: 0.9, height: 2.1, sill: 0 },
  doubleDoor: { width: 1.6, height: 2.1, sill: 0 },
  windowSmall: { width: 0.8, height: 0.8, sill: 1.2 },
  windowTall: { width: 0.8, height: 1.6, sill: 0.6 },
}

export const WALL_COLORS: readonly WallColor[] = ['chalk', 'sand', 'sage', 'clay', 'slate', 'ink']
export const WALL_COLOR_HEX: Record<WallColor, string> = {
  chalk: '#f3efe6',
  sand: '#e3cfa8',
  sage: '#9db08c',
  clay: '#c08d76',
  slate: '#75858f',
  ink: '#363a45',
}

export const FLOOR_MATERIALS: readonly FloorMaterial[] = ['oak', 'tile', 'stone', 'concrete']

export const ROOF_STYLES: readonly RoofStyle[] = ['flat', 'gable']
export const ROOF_PITCH_MIN = 15
export const ROOF_PITCH_MAX = 60
export const ROOF_PITCH_DEFAULT = 35
export const ROOF_OVERHANG = 0.3

/** hotkeys are the 1-based position in this list */
export const TOOL_IDS: readonly ToolId[] = ['select', 'wall', 'room', 'opening', 'floor', 'roof', 'paint']
export const CUTAWAY_MODES: readonly CutawayMode[] = ['up', 'cutaway', 'down']

/** the one accent: active tool, selection highlight, primary button */
export const COLOR_POP = '#d2693c'
export const COLOR_INVALID = '#e5484d'
export const INVALID_OPACITY = 0.5

export const HISTORY_LIMIT = 200
export const MIN_SHAPE_NODES = 3

export const STORAGE_KEY = 'house-builder:doc'
export const AUTOSAVE_DELAY_MS = 300
export const TOAST_MS = 2500
