import { create } from 'zustand'
import {
  BLUR_DEFAULT,
  BLUR_MAX,
  BLUR_MIN,
  COLUMN_WIDTH_DEFAULT,
  CUTAWAY_MODES,
  OPENING_PRESETS,
  ROOF_OVERHANG,
  ROOF_PITCH_DEFAULT,
  ROOF_PITCH_MAX,
  ROOF_PITCH_MIN,
  ROOF_SLAB_DEFAULT,
  SHAPE_GRID_SIZES,
  SHAPE_GRID_STEP,
  TOAST_ACTION_MS,
  TOAST_MS,
  GROUND_LEVEL_ID,
  WALL_GRID_SIZES,
  WALL_GRID_STEP,
  WALL_HEIGHT,
} from './constants'
import { DEFAULT_FINISH } from './finishes'
import type {
  CameraMode,
  CutawayMode,
  FloorFinishKind,
  FloorMode,
  FloorShape,
  Column,
  HoveredNode,
  Opening,
  OpeningPreset,
  OpeningSpec,
  RoofShape,
  RoofStyle,
  Selection,
  Id,
  ToolId,
  Vec3,
  VoidShape,
  WallFinish,
} from './types'

export interface ToastAction {
  label: string
  run: () => void
}

export interface Toast {
  id: number
  message: string
  action?: ToastAction
}

/** What a new roof gets besides its style and pitch; `overhang` goes on every edge of it. v57: `finishes`, once one was painted by hand. */
export type RoofSettings = { overhang: number; finishes?: Partial<Record<'flat' | 'pitched', Pick<RoofShape, 'slopes' | 'ends'>>> } & Pick<RoofShape, 'baseOffset' | 'slabThickness'>
export type ColumnSettings = Pick<Column, 'section' | 'width' | 'height' | 'finish'>
export type FloorSettings = Pick<FloorShape, 'height' | 'sideFinish'>
export interface GridSizes {
  wall: (typeof WALL_GRID_SIZES)[number]
  shape: (typeof SHAPE_GRID_SIZES)[number]
}

/** View mode's state (SPEC v8.1 Q6). `was` is what editing goes back to on leaving. */
export interface Viewing {
  /** the highest level shown */
  slice: Id
  /** whether roofs are shown */
  roofs: boolean
  /** v14: `cameraMode` is the editing camera (orbit or plan) to go back to */
  was: { tool: ToolId; activeLevelId: Id; cutaway: CutawayMode; selected: Selection[]; cameraMode?: CameraMode }
}

interface UIState {
  tool: ToolId
  /**
   * The level the tools work on. Can briefly name a level that no longer exists (after an undo);
   * read it through core/levels (activeLevel, useActiveLevel), which fall back to the ground.
   */
  activeLevelId: Id
  cutaway: CutawayMode
  focusBlur: boolean
  /** the focus blur's strength (DepthOfField bokehScale), BLUR_MIN..BLUR_MAX; kept while blur is off */
  blurStrength: number
  /** whether the build grid is drawn; snapping works either way (SPEC v8.1 Q3) */
  gridShown: boolean
  /** the snapping steps in metres: wall and room tools, and points (SPEC v9 Q15); not stored */
  gridSizes: GridSizes
  /** object snapping (SPEC v11 Q4): on by default; Ctrl held during a drag turns it off for that moment; not stored */
  objectSnap: boolean
  /**
   * Edit mode (SPEC v9 Q2): the precise handles (points, bend spheres, the turning ring) in place of
   * the size arrows. Only means something under the select tool: read it through useEditing.
   */
  editing: boolean
  /**
   * View mode (SPEC v8.1 Q6): every level up to `slice` shown, nothing editable; null while editing.
   * Entered and left only through `enterView` / `leaveView` (features/view).
   */
  viewing: Viewing | null
  /**
   * v14: how the house is looked at (SPEC v14 rule 3); not saved. Orbit and Plan edit; Elevation and Walk are View
   * mode's. Change it through chooseCameraMode (features/view/cameraMode), which enters or leaves View mode with it.
   */
  cameraMode: CameraMode
  /** v14: the side Elevation looks from: 0 south (from +z), 1 east (from +x), 2 north (from -z), 3 west (from -x) */
  elevationSide: ElevationSide
  /**
   * The one selected object, or null when none or several are (SPEC v8 Q11). Kept in step with
   * `selected` both ways, so v1–v7 cards and tests that set it directly keep working.
   */
  selection: Selection | null
  /** Everything selected (the group), in the order it was picked. */
  selected: Selection[]
  hoveredNode: HoveredNode | null
  /**
   * v20 rule 5: the node a finger tapped, in edit mode. Drawn as hovered and deleted by Delete, as the hovered one is; kept
   * apart from hover, which a finger loses as it lifts (touch sends pointerout after pointerup).
   */
  pickedNode: HoveredNode | null
  /**
   * World point under the cursor, or null when the cursor is off the canvas.
   * The same Vector3 is mutated in place as the cursor moves, so read it with
   * useUI.getState() inside useFrame; subscribing will not report movement.
   */
  pointerWorld: Vec3 | null

  /** the preset last chosen in the opening tool's card */
  openingPreset: OpeningPreset
  /** what the opening tool places next: the preset's spec, as changed in the card */
  openingSpec: OpeningSpec
  openingFlip: boolean
  /** v12: the depth in the wall of the next opening, carried from a copied one; absent = the middle */
  openingDepth?: Opening['depth']
  /** the kind of floor the floor tool draws next, in that kind's own colour */
  floorMaterial: FloorFinishKind
  /** what the floor tool draws: floors (platforms) or voids */
  floorMode: FloorMode
  /** v39: how a void is drawn */
  voidShape: VoidShape
  /** v46 (SPEC v46 rule 16): the floor tool draws every point Smooth */
  floorDrawSmooth: boolean
  /** v46: the roof tool draws every point Smooth, while its style is flat */
  roofDrawSmooth: boolean
  /** what the floor tool gives a new floor besides its finish: a platform's height and sides */
  floorSettings: FloorSettings
  roofStyle: RoofStyle
  /** gable slope A, or a cone's pitch */
  roofPitchDeg: number
  /** gable slope B */
  roofPitchDegB: number
  roofRidgeAlongFirstEdge: boolean
  /** what the roof tool gives a new roof */
  roofSettings: RoofSettings
  /** what the paint tool puts on a wall side */
  paintFinish: WallFinish
  /** what the column tool places next */
  columnSettings: ColumnSettings

  toasts: Toast[]

  setTool: (tool: ToolId) => void
  /** Also clears selection and hover, which belong to the level they were made on. */
  setActiveLevel: (id: Id) => void
  setCutaway: (cutaway: CutawayMode) => void
  cycleCutaway: () => void
  toggleFocusBlur: () => void
  /** Also switches blur on. */
  setBlurStrength: (strength: number) => void
  toggleGrid: () => void
  setGridSizes: (patch: Partial<GridSizes>) => void
  setObjectSnap: (on: boolean) => void
  setEditing: (on: boolean) => void
  /** Only the mode itself: chooseCameraMode (features/view/cameraMode) also enters or leaves View mode. */
  setCameraMode: (mode: CameraMode) => void
  setElevationSide: (side: ElevationSide) => void
  /** Selects exactly this one object (or nothing). */
  setSelection: (selection: Selection | null) => void
  /** Selects exactly these objects. */
  setSelected: (selected: Selection[]) => void
  setHoveredNode: (hoveredNode: HoveredNode | null) => void
  setPickedNode: (pickedNode: HoveredNode | null) => void
  /** Also resets openingSpec to the preset's. */
  setOpeningPreset: (preset: OpeningPreset) => void
  setOpeningSpec: (patch: Partial<OpeningSpec>) => void
  toggleOpeningFlip: () => void
  setFloorMaterial: (material: FloorFinishKind) => void
  setFloorMode: (mode: FloorMode) => void
  setVoidShape: (shape: VoidShape) => void
  setFloorDrawSmooth: (smooth: boolean) => void
  setRoofDrawSmooth: (smooth: boolean) => void
  setFloorSettings: (patch: Partial<FloorSettings>) => void
  setRoofStyle: (style: RoofStyle) => void
  setRoofPitchDeg: (deg: number) => void
  setRoofPitchDegB: (deg: number) => void
  toggleRoofRidge: () => void
  setRoofSettings: (patch: Partial<RoofSettings>) => void
  setPaintFinish: (finish: WallFinish) => void
  setColumnSettings: (patch: Partial<ColumnSettings>) => void
  toast: (message: string, action?: ToastAction) => void
}

let nextToastId = 1

/**
 * v12: what a selection becomes before it is made: a repeat's copy or member picks the repeat (SPEC v12 rule 3).
 * core/pick sets it, which knows the house; until then a selection is taken as it is.
 */
export type SelectionLift = (next: Selection[], current: readonly Selection[]) => Selection[]
let lift: SelectionLift = (next) => next
export const setSelectionLift = (next: SelectionLift) => void (lift = next)

/** v48 (SPEC v48 rule 5): the group one picked object stands for (a follower's parts); core/pick sets it. */
let widen: (one: Selection) => Selection[] = (one) => [one]
export const setSelectionWiden = (next: (one: Selection) => Selection[]) => void (widen = next)

/**
 * v14: whether an object may become the selection; a locked one may not (SPEC v14 rule 2). core/visibility sets it,
 * which knows the house; until then everything may.
 */
export type SelectableFilter = (one: Selection) => boolean
let selectable: SelectableFilter = () => true
export const setSelectableFilter = (next: SelectableFilter) => void (selectable = next)

/** v14: Elevation's four sides, south first */
export type ElevationSide = 0 | 1 | 2 | 3

// Always read this store through a selector, e.g. useUI((s) => s.tool): a bare
// useUI() call re-renders on every change.
export const useUI = create<UIState>()((set) => ({
  tool: 'select',
  activeLevelId: GROUND_LEVEL_ID,
  cutaway: 'up',
  focusBlur: false,
  blurStrength: BLUR_DEFAULT,
  gridShown: true,
  gridSizes: { wall: WALL_GRID_STEP, shape: SHAPE_GRID_STEP },
  objectSnap: true,
  editing: false,
  viewing: null,
  cameraMode: 'orbit',
  elevationSide: 0,
  selection: null,
  selected: [],
  hoveredNode: null,
  pickedNode: null,
  pointerWorld: null,

  openingPreset: 'door',
  openingSpec: structuredClone(OPENING_PRESETS.door),
  openingFlip: false,
  floorMaterial: 'oak',
  floorMode: 'floor',
  voidShape: 'points',
  floorDrawSmooth: false,
  roofDrawSmooth: false,
  floorSettings: { height: 0, sideFinish: { kind: 'plaster', color: 'chalk' } },
  roofStyle: 'gable',
  roofPitchDeg: ROOF_PITCH_DEFAULT,
  roofPitchDegB: ROOF_PITCH_DEFAULT,
  roofRidgeAlongFirstEdge: true,
  roofSettings: {
    overhang: ROOF_OVERHANG,
    baseOffset: 0,
    slabThickness: ROOF_SLAB_DEFAULT,
  },
  paintFinish: { kind: 'plaster', color: 'sage' },
  columnSettings: {
    section: 'square',
    width: COLUMN_WIDTH_DEFAULT,
    height: WALL_HEIGHT,
    finish: DEFAULT_FINISH.steel(),
  },

  toasts: [],

  // Selection and hover belong to the tool that made them; carrying them over
  // would let Del remove something the new tool does not highlight. Edit mode is the select tool's.
  setTool: (tool) =>
    set((s) => (s.tool === tool ? s : { tool, editing: false, selection: null, selected: [], hoveredNode: null, pickedNode: null })),
  setActiveLevel: (activeLevelId) =>
    set((s) => (s.activeLevelId === activeLevelId ? s : { activeLevelId, selection: null, selected: [], hoveredNode: null, pickedNode: null })),
  setCutaway: (cutaway) => set({ cutaway }),
  cycleCutaway: () =>
    set((s) => ({
      cutaway: CUTAWAY_MODES[(CUTAWAY_MODES.indexOf(s.cutaway) + 1) % CUTAWAY_MODES.length],
    })),
  toggleFocusBlur: () => set((s) => ({ focusBlur: !s.focusBlur })),
  setBlurStrength: (strength) =>
    set({ focusBlur: true, blurStrength: Math.min(BLUR_MAX, Math.max(BLUR_MIN, strength)) }),
  toggleGrid: () => set((s) => ({ gridShown: !s.gridShown })),
  setGridSizes: (patch) => set((s) => ({ gridSizes: { ...s.gridSizes, ...patch } })),
  setObjectSnap: (objectSnap) => set({ objectSnap }),
  setEditing: (editing) => set({ editing }),
  setCameraMode: (cameraMode) => set({ cameraMode }),
  setElevationSide: (elevationSide) => set({ elevationSide }),
  setSelection: (selection) => {
    const [one = null] = selection ? lift([selection], useUI.getState().selected).filter(selectable) : []
    // v48 (SPEC v48 rule 5): a follower's part picked brings all its parts, a group.
    const group = one ? widen(one).filter(selectable) : []
    if (group.length > 1) return set({ selection: null, selected: group })
    set({ selection: one, selected: one ? [one] : [] })
  },
  setSelected: (next) => {
    const selected = lift(next, useUI.getState().selected).filter(selectable)
    set({ selected, selection: selected.length === 1 ? selected[0] : null })
  },
  setHoveredNode: (hoveredNode) => set({ hoveredNode }),
  setPickedNode: (pickedNode) => set({ pickedNode }),
  setOpeningPreset: (openingPreset) =>
    set({
      openingPreset,
      openingSpec: structuredClone(OPENING_PRESETS[openingPreset]),
      openingDepth: undefined,
    }),
  setOpeningSpec: (patch) => set((s) => ({ openingSpec: { ...s.openingSpec, ...patch } })),
  toggleOpeningFlip: () => set((s) => ({ openingFlip: !s.openingFlip })),
  setFloorMaterial: (floorMaterial) => set({ floorMaterial }),
  setFloorMode: (floorMode) => set({ floorMode }),
  setVoidShape: (voidShape) => set({ voidShape }),
  setFloorDrawSmooth: (floorDrawSmooth) => set({ floorDrawSmooth }),
  setRoofDrawSmooth: (roofDrawSmooth) => set({ roofDrawSmooth }),
  setFloorSettings: (patch) => set((s) => ({ floorSettings: { ...s.floorSettings, ...patch } })),
  setRoofStyle: (roofStyle) => set({ roofStyle }),
  setRoofPitchDeg: (deg) =>
    set({
      roofPitchDeg: Math.min(ROOF_PITCH_MAX, Math.max(ROOF_PITCH_MIN, deg)),
    }),
  setRoofPitchDegB: (deg) =>
    set({
      roofPitchDegB: Math.min(ROOF_PITCH_MAX, Math.max(ROOF_PITCH_MIN, deg)),
    }),
  // Turning the ridge swaps which sides are A and B, so the slopes start level again.
  toggleRoofRidge: () => set((s) => ({ roofRidgeAlongFirstEdge: !s.roofRidgeAlongFirstEdge, roofPitchDegB: s.roofPitchDeg })),
  setRoofSettings: (patch) => set((s) => ({ roofSettings: { ...s.roofSettings, ...patch } })),
  setPaintFinish: (paintFinish) => set({ paintFinish }),
  setColumnSettings: (patch) => set((s) => ({ columnSettings: { ...s.columnSettings, ...patch } })),

  toast: (message, action) => {
    const id = nextToastId++
    // Repeating a message restarts its timer; at most three are on screen.
    set((s) => ({
      toasts: [...s.toasts.filter((t) => t.message !== message), { id, message, action }].slice(-3),
    }))
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), action ? TOAST_ACTION_MS : TOAST_MS)
  },
}))

/** Whether edit mode is on (SPEC v9 Q2): it belongs to the select tool. */
export const isEditing = (s: Pick<UIState, 'tool' | 'editing'>) => s.tool === 'select' && s.editing

/** Whether edit mode is on: the precise handles show, the size arrows do not. */
export const useEditing = (): boolean => useUI(isEditing)

/** Whether `selection` names exactly what `selected` holds. */
const inStep = ({ selection, selected }: Pick<UIState, 'selection' | 'selected'>) =>
  selected.length === 1 ? selected[0] === selection : selection === null

// Anything that writes one of the two directly (setState in a test, an older feature) brings the other
// along: the one that changed wins.
useUI.subscribe((state, previous) => {
  if (inStep(state)) return
  if (state.selected !== previous.selected) useUI.setState({ selection: state.selected.length === 1 ? state.selected[0] : null })
  else useUI.setState({ selected: state.selection ? [state.selection] : [] })
})
