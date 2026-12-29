import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { isLotEmpty } from '../core/bulldoze'
import { BLUR_MAX, BLUR_MIN, BLUR_STEP, SHAPE_GRID_SIZES, WALL_GRID_SIZES } from '../core/constants'
import { useProjects } from '../core/projects'
import { exportDoc, importFile } from '../core/save'
import { useAtmosphere, useAtmosphereStore } from '../core/atmosphere'
import { useBounce, useBounceStore } from '../core/bounce'
import { useTracedGlass, useTracedGlassStore } from '../core/tracedGlass'
import { otherLook, useLook, useLookStore } from '../core/look'
import { usePhoto, usePhotoStore } from '../core/photo'
import { useHouse } from '../core/store'
import { commitSite, DAYS_IN_YEAR, dayLabel, HOUR_STEP, hourLabel, useSunSettings, type SiteField } from '../core/sunSettings'
import type { Mood } from '../core/moods'
import { LATITUDE_MAX } from '../core/constants'
import type { CameraMode, CutawayMode } from '../core/types'
import { useUI } from '../core/ui'
import { listFlagged } from '../core/visibility'
import { rendererChoice } from '../scene/renderer'
import { chooseCameraMode } from '../features/view/cameraMode'
import { toggleView, toggleViewRoofs } from '../features/view/view'
import { OptionButton } from './controls'
import { HiddenList } from './HiddenList'
import { PartsPanel } from './PartsPanel'
import { ProjectsPanel } from './ProjectsPanel'
import {
  blurIcon,
  bulldozeIcon,
  cameraIcons,
  cutawayIcons,
  editIcon,
  exportIcon,
  gridIcon,
  importIcon,
  measureIcon,
  projectsIcon,
  redoIcon,
  roofIcon,
  undoIcon,
  viewIcon,
} from './icons'
import { measured } from '../features/bar/barLayout'
import { pressName, useBar } from '../features/bar/barStore'
import { ClearancesSwitch } from '../features/furniture/ClearancesSwitch'
import { DimensionsSwitch } from '../features/rooms/DimensionsSwitch'
import { SiteDiagramSwitch } from '../features/sitediagram/SiteDiagramSwitch'
import { ImagePanel } from '../features/refimage/ImagePanel'

const CUTAWAY_LABELS: Record<CutawayMode, string> = { up: 'Up', roofOff: 'Roof off', cutaway: 'Cut', down: 'Down' }
const CUTAWAY_NAMES: Record<CutawayMode, string> = {
  up: 'walls up',
  roofOff: 'roofs off',
  cutaway: 'cutaway',
  down: 'walls down',
}

function HistoryButtons() {
  const canUndo = useHouse((s) => s.canUndo)
  const canRedo = useHouse((s) => s.canRedo)
  return (
    <div className="cluster-group">
      <button
        type="button"
        className="icon-button"
        aria-label="Undo"
        title="Undo (Ctrl+Z)"
        disabled={!canUndo}
        onClick={() => useHouse.getState().undo()}
      >
        {undoIcon}
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Redo"
        title="Redo (Ctrl+Y)"
        disabled={!canRedo}
        onClick={() => useHouse.getState().redo()}
      >
        {redoIcon}
      </button>
    </div>
  )
}

/** The blur button opens this: on or off, and how strong (SPEC v8.1 Q1). B still toggles. */
function BlurPopover({ onClose }: { onClose: () => void }) {
  const focusBlur = useUI((s) => s.focusBlur)
  const strength = useUI((s) => s.blurStrength)
  return (
    <section className="blur-popover level-card" aria-label="Focus blur" onKeyDown={(event) => event.key === 'Escape' && onClose()}>
      <div className="popover-row">
        <span>Blur</span>
        <div className="option-row">
          <OptionButton selected={!focusBlur} onClick={() => focusBlur && useUI.getState().toggleFocusBlur()}>
            Off
          </OptionButton>
          <OptionButton selected={focusBlur} onClick={() => focusBlur || useUI.getState().toggleFocusBlur()}>
            On
          </OptionButton>
        </div>
      </div>
      <label className="popover-row">
        <span>Strength</span>
        <input
          type="range"
          className="strength-slider"
          min={BLUR_MIN}
          max={BLUR_MAX}
          step={BLUR_STEP}
          value={strength}
          onChange={(event) => useUI.getState().setBlurStrength(Number(event.target.value))}
        />
        <output className="popover-value">{strength.toFixed(1)}</output>
      </label>
    </section>
  )
}

/** A button's popover: open or not, and the element a press must land outside of to close it. */
function usePopover() {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  // A press anywhere else closes the popover.
  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])
  return { open, setOpen, root }
}

/** The Look switch (SPEC v21 rule 1): Classic or New, kept in this browser. Pressed means New. */
export function LookButton() {
  const look = useLookStore((s) => s.look)
  return (
    <button
      type="button"
      className="icon-button cutaway-button"
      aria-label="Look"
      aria-pressed={look === 'new'}
      title="Look: Classic or New"
      onClick={() => useLookStore.getState().setLook(otherLook(look))}
    >
      <span aria-hidden="true">Look</span>
    </button>
  )
}

/** One of the site's numbers: typed freely, committed (clamped, one "Site" step) on blur or Enter. */
function SiteInput({ field, label, min, max }: { field: SiteField; label: string; min?: number; max?: number }) {
  const value = useHouse((s) => s.doc.site[field])
  const settle = (input: HTMLInputElement) => {
    commitSite(field, input.value.trim() === '' ? Number.NaN : Number(input.value))
    // What the doc holds now: the clamped (or wrapped) value, or the old one when the text was not a number.
    input.value = String(useHouse.getState().doc.site[field])
  }
  // North has no range to stop the arrow keys at: they wrap past 359 and below 0, so the step is taken here.
  const stepWrapped = (input: HTMLInputElement, step: number) => {
    const current = Number(input.value)
    commitSite(field, (Number.isFinite(current) ? current : useHouse.getState().doc.site[field]) + step)
    input.value = String(useHouse.getState().doc.site[field])
  }
  return (
    <label className="popover-row">
      <span>{label}</span>
      <input
        key={value}
        type="number"
        className="sun-field"
        aria-label={label}
        min={min}
        max={max}
        defaultValue={value}
        onBlur={(event) => settle(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') settle(event.currentTarget)
          else if (field === 'north' && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
            event.preventDefault()
            stepWrapped(event.currentTarget, event.key === 'ArrowUp' ? 1 : -1)
          }
        }}
      />
    </label>
  )
}

const MOODS: readonly { mood: Mood; label: string }[] = [
  { mood: 'noon', label: 'Noon' },
  { mood: 'golden', label: 'Golden hour' },
]

/** v51 (SPEC v51 rules 4 and 5): the light moods, one press each. Overcast is weather: pressed again, it clears. */
function MoodRow() {
  const picked = useSunSettings((s) => s.mood)
  const overcast = useSunSettings((s) => s.weather === 'overcast')
  const { pickMood, setWeather } = useSunSettings.getState()
  return (
    <div className="option-row mood-row" role="group" aria-label="Light mood">
      {MOODS.map(({ mood, label }) => (
        <OptionButton key={mood} selected={picked === mood} onClick={() => pickMood(mood)}>
          {label}
        </OptionButton>
      ))}
      <OptionButton selected={overcast} onClick={() => setWeather(overcast ? 'clear' : 'overcast')}>
        Overcast
      </OptionButton>
      <OptionButton selected={picked === 'night'} onClick={() => pickMood('night')}>
        Night
      </OptionButton>
    </div>
  )
}

/** The Sun button opens this, in New only (SPEC v21 21c, C4): the time of day and the site, which turn the sun. */
export function SunPopover({ onClose }: { onClose: () => void }) {
  const hour = useSunSettings((s) => s.hour)
  const day = useSunSettings((s) => s.day)
  return (
    <section className="blur-popover sun-popover level-card" aria-label="Sun" onKeyDown={(event) => event.key === 'Escape' && onClose()}>
      <MoodRow />
      <label className="popover-row">
        <span>Time</span>
        <input
          type="range"
          className="strength-slider"
          aria-label="Time of day"
          min={0}
          max={24}
          step={HOUR_STEP}
          value={hour}
          onChange={(event) => useSunSettings.getState().setHour(Number(event.target.value))}
        />
        <output className="popover-value">{hourLabel(hour)}</output>
      </label>
      <label className="popover-row">
        <span>Day</span>
        <input
          type="range"
          className="strength-slider"
          aria-label="Day of the year"
          min={1}
          max={DAYS_IN_YEAR}
          step={1}
          value={day}
          onChange={(event) => useSunSettings.getState().setDay(Number(event.target.value))}
        />
        <output className="popover-value">{dayLabel(day)}</output>
      </label>
            <SiteInput field="latitude" label="Latitude" min={-LATITUDE_MAX} max={LATITUDE_MAX} />
      <SiteInput field="north" label="North" />
      <AtmosphereRow />
      {rendererChoice() === 'webgpu' && (
        <>
          <BounceRow />
          <TracedGlassRow />
        </>
      )}
      <PhotoRow />
    </section>
  )
}

/** v51 (SPEC v51 rule 11): the glow, the haze and the sun rays, together. */
function AtmosphereRow() {
  const atmosphere = useAtmosphere()
  const { setAtmosphere } = useAtmosphereStore.getState()
  return (
    <div className="popover-row setting-row">
      <span>Atmosphere</span>
      <div className="option-row" role="group" aria-label="Atmosphere">
        <OptionButton selected={atmosphere === 'off'} onClick={() => setAtmosphere('off')}>
          Off
        </OptionButton>
        <OptionButton selected={atmosphere === 'on'} onClick={() => setAtmosphere('on')}>
          On
        </OptionButton>
      </div>
    </div>
  )
}

/** v29's bounced light (DDGI), which only WebGPU draws: the row is absent on WebGL. */
function BounceRow() {
  const bounce = useBounce()
  const { setBounce } = useBounceStore.getState()
  return (
    <div className="popover-row setting-row">
      <span>Bounced light</span>
      <div className="option-row">
        <OptionButton selected={bounce === 'off'} onClick={() => setBounce('off')}>
          Off
        </OptionButton>
        <OptionButton selected={bounce === 'on'} onClick={() => setBounce('on')}>
          On
        </OptionButton>
      </div>
    </div>
  )
}

/**
 * v35's traced glass (SPEC v35 rule 1), on top of Bounced light and so WebGPU only: greyed while Bounced light is Off,
 * when it cannot act, and the stored choice is kept for Bounced light On again.
 */
export function TracedGlassRow() {
  const tracedGlass = useTracedGlass()
  const needs = useBounce() === 'off'
  const { setTracedGlass } = useTracedGlassStore.getState()
  const title = needs ? 'Needs Bounced light' : undefined
  return (
    <div className="popover-row setting-row" title={title}>
      <span>Traced glass</span>
      <div className="option-row">
        <OptionButton selected={tracedGlass === 'off'} disabled={needs} title={title} onClick={() => setTracedGlass('off')}>
          Off
        </OptionButton>
        <OptionButton selected={tracedGlass === 'on'} disabled={needs} title={title} onClick={() => setTracedGlass('on')}>
          On
        </OptionButton>
      </div>
    </div>
  )
}

/** v31's photo textures (Poly Haven maps on brick, oak and shingle), which both renderers draw. */
function PhotoRow() {
  const photo = usePhoto()
  const { setPhoto } = usePhotoStore.getState()
  return (
    <div className="popover-row setting-row">
      <span>Photo textures</span>
      <div className="option-row">
        <OptionButton selected={photo === 'off'} onClick={() => setPhoto('off')}>
          Off
        </OptionButton>
        <OptionButton selected={photo === 'on'} onClick={() => setPhoto('on')}>
          On
        </OptionButton>
      </div>
    </div>
  )
}

/** The Sun's button: only in New, where there is a sun to move. */
export function SunButton() {
  const look = useLook()
  const { open, setOpen, root } = usePopover()
  // Leaving New closes the popover: the button goes, and a popover left open would show again on the return to New.
  useEffect(() => {
    if (look !== 'new') setOpen(false)
  }, [look, setOpen])
  if (look !== 'new') return null
  return (
    <div className="popover-anchor" ref={root}>
      <button
        type="button"
        className="icon-button cutaway-button"
        aria-label="Sun"
        aria-expanded={open}
        title="Sun and time of day"
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true">Sun</span>
      </button>
      {open && <SunPopover onClose={() => setOpen(false)} />}
    </div>
  )
}

function BlurButton() {
  const focusBlur = useUI((s) => s.focusBlur)
  const { open, setOpen, root } = usePopover()
  return (
    <div className="popover-anchor" ref={root}>
      <button
        type="button"
        className="icon-button"
        aria-label="Focus blur"
        aria-pressed={focusBlur}
        aria-expanded={open}
        title="Focus blur: on, off and strength (B toggles)"
        onClick={() => setOpen(!open)}
      >
        {blurIcon}
      </button>
      {open && <BlurPopover onClose={() => setOpen(false)} />}
    </div>
  )
}

/** "0.25 m" */
const sizeLabel = (metres: number) => `${metres} m`

/** The grid button opens this: shown or not, and the two snapping steps (SPEC v9 Q15). G still toggles. */
export function GridPopover({ onClose }: { onClose: () => void }) {
  const gridShown = useUI((s) => s.gridShown)
  const objectSnap = useUI((s) => s.objectSnap)
  const sizes = useUI((s) => s.gridSizes)
  const { toggleGrid, setGridSizes, setObjectSnap } = useUI.getState()
  return (
    <section className="blur-popover grid-popover level-card" aria-label="Grid" onKeyDown={(event) => event.key === 'Escape' && onClose()}>
      <div className="popover-row">
        <span>Show grid</span>
        <div className="option-row">
          <OptionButton selected={!gridShown} onClick={() => gridShown && toggleGrid()}>
            Off
          </OptionButton>
          <OptionButton selected={gridShown} onClick={() => gridShown || toggleGrid()}>
            On
          </OptionButton>
        </div>
      </div>
      <div className="popover-row">
        <span>Snap to objects</span>
        <div className="option-row">
          <OptionButton selected={!objectSnap} onClick={() => objectSnap && setObjectSnap(false)}>
            Off
          </OptionButton>
          <OptionButton selected={objectSnap} onClick={() => objectSnap || setObjectSnap(true)}>
            On
          </OptionButton>
        </div>
      </div>
      <div className="popover-row">
        <span>Walls</span>
        <div className="option-row">
          {WALL_GRID_SIZES.map((wall) => (
            <OptionButton key={wall} selected={sizes.wall === wall} onClick={() => setGridSizes({ wall })}>
              {sizeLabel(wall)}
            </OptionButton>
          ))}
        </div>
      </div>
      <div className="popover-row">
        <span>Points</span>
        <div className="option-row">
          {SHAPE_GRID_SIZES.map((shape) => (
            <OptionButton key={shape} selected={sizes.shape === shape} onClick={() => setGridSizes({ shape })}>
              {sizeLabel(shape)}
            </OptionButton>
          ))}
        </div>
      </div>
      {/* v56 (SPEC v56 rule 16) */}
      <p className="popover-hint">Hold Alt while you place or drag: nothing snaps</p>
    </section>
  )
}

function GridButton() {
  const gridShown = useUI((s) => s.gridShown)
  const { open, setOpen, root } = usePopover()
  return (
    <div className="popover-anchor" ref={root}>
      <button
        type="button"
        className="icon-button"
        aria-label="Grid"
        aria-pressed={gridShown}
        aria-expanded={open}
        title="Grid: shown or not, and its sizes (G toggles); snapping works either way, and Alt held stops it"
        onClick={() => setOpen(!open)}
      >
        {gridIcon}
      </button>
      {open && <GridPopover onClose={() => setOpen(false)} />}
    </div>
  )
}

/** v57 (SPEC v57 rule 1): Measure is no part of a house and so not in the row. */
function MeasureButton() {
  const measuring = useBar((s) => s.part === 'measure')
  return (
    <button type="button" className="icon-button" aria-label="Measure" aria-pressed={measuring} aria-keyshortcuts="M" title="Measure between two points (M)" onClick={(event) => pressName('measure', event.detail)}>
      {measureIcon}
    </button>
  )
}

/** Edit mode's switch (SPEC v9 Q2), under the select tool only; Tab does the same. */
function EditButton() {
  const select = useUI((s) => s.tool === 'select')
  const editing = useUI((s) => s.editing)
  if (!select) return null
  return (
    <div className="cluster-group">
      <button
        type="button"
        className="icon-button edit-button"
        aria-label="Edit"
        aria-pressed={editing}
        // Tab keeps switching edit mode with the focus here (core/keyboard), as it does from the 3D view.
        data-edit-mode-switch=""
        title="Edit mode: points, bends and turning (Tab)"
        onClick={() => useUI.getState().setEditing(!editing)}
      >
        {editIcon}
      </button>
    </div>
  )
}

const CAMERA_MODES: readonly CameraMode[] = ['orbit', 'plan', 'elevation', 'walk']
const CAMERA_LABELS: Record<CameraMode, string> = { orbit: 'Orbit', plan: 'Plan', elevation: 'Elevation', walk: 'Walk' }
const CAMERA_TITLES: Record<CameraMode, string> = {
  orbit: 'Orbit: turn round the house and build',
  plan: 'Plan: look straight down and build (T)',
  elevation: 'Elevation: the house from one side, to look at',
  walk: 'Walk: stand inside the house and walk round it',
}

/** The camera modes (SPEC v14 rule 3): Orbit and Plan edit, Elevation and Walk take you into View mode. */
function CameraSwitch() {
  const mode = useUI((s) => s.cameraMode)
  return (
    <div className="cluster-group" role="group" aria-label="Camera">
      {CAMERA_MODES.map((one) => (
        <button
          key={one}
          type="button"
          className="icon-button cutaway-button camera-button"
          aria-label={CAMERA_LABELS[one]}
          aria-pressed={mode === one}
          title={CAMERA_TITLES[one]}
          onClick={() => chooseCameraMode(one)}
        >
          {cameraIcons[one]}
          {/* Hidden on narrow screens (hud.css), where the switch would run into the level picker. */}
          <span className="camera-label" aria-hidden="true">
            {CAMERA_LABELS[one]}
          </span>
        </button>
      ))}
    </div>
  )
}

/** Enters view mode, and is the way out of it (V). */
function ViewModeButton() {
  const viewing = useUI((s) => s.viewing !== null)
  return (
    <button type="button" className="icon-button" aria-label="View" aria-pressed={viewing} title="View mode (V)" onClick={toggleView}>
      {viewIcon}
    </button>
  )
}

/** All that view mode's top bar holds (SPEC v8.1 Q6). No grid button: view mode shows no grid. */
function ViewingButtons() {
  const roofs = useUI((s) => s.viewing?.roofs ?? true)
  return (
    <>
      <CameraSwitch />
      <div className="cluster-group">
        <ViewModeButton />
        <button type="button" className="icon-button" aria-label="Roofs" aria-pressed={roofs} title="Show the roofs" onClick={toggleViewRoofs}>
          {roofIcon}
        </button>
        <BlurButton />
      </div>
    </>
  )
}

function ViewButtons() {
  const cutaway = useUI((s) => s.cutaway)
  return (
    <>
      <CameraSwitch />
      <div className="cluster-group">
        <button
          type="button"
          className="icon-button cutaway-button"
          aria-label={`Cutaway mode: ${CUTAWAY_NAMES[cutaway]}`}
          title="Cycle cutaway mode (C)"
          onClick={() => useUI.getState().cycleCutaway()}
        >
          {cutawayIcons[cutaway]}
          <span aria-hidden="true">{CUTAWAY_LABELS[cutaway]}</span>
        </button>
        {/* v18: the Clearances switch (track Z) */}
        <ClearancesSwitch />
        {/* v22: the Dimensions switch, Plan only */}
        <DimensionsSwitch />
        {/* v22: the reference image's button, Plan only, with a project open */}
        <ImageButton />
        {/* v23: the site diagram's switch (Sun & wind), Plan only */}
        <SiteDiagramSwitch />
        <BlurButton />
        <LookButton />
        <SunButton />
        <GridButton />
        <MeasureButton />
        <ViewModeButton />
      </div>
    </>
  )
}

/** The reference image's button (SPEC v22 22c): Plan only, and only with a project open (never in ?ref= mode). */
function ImageButton() {
  const { open, setOpen, root } = usePopover()
  const plan = useUI((s) => s.cameraMode === 'plan')
  const hasProject = useProjects((s) => s.openId !== null)
  // Leaving Plan closes the panel: the button goes, and a panel left open would show again on the return to Plan.
  useEffect(() => {
    if (!plan) setOpen(false)
  }, [plan, setOpen])
  if (!plan || !hasProject) return null
  return (
    <div className="popover-anchor" ref={root}>
      <button
        type="button"
        className="icon-button cutaway-button"
        aria-label="Image"
        aria-expanded={open}
        title="Reference image: a PNG or JPG under this level, scaled by two clicked points (Plan only)"
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true">Image</span>
      </button>
      {open && <ImagePanel onClose={() => setOpen(false)} />}
    </div>
  )
}

/** Opens the saved parts (SPEC v12 rule 5). */
function PartsButton() {
  const { open, setOpen, root } = usePopover()
  return (
    <div className="popover-anchor" ref={root}>
      <button
        type="button"
        className="icon-button cutaway-button"
        aria-label="Parts"
        aria-expanded={open}
        title="Saved parts: place one again, in any house"
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true">Parts</span>
      </button>
      {open && <PartsPanel onClose={() => setOpen(false)} />}
    </div>
  )
}

/** Opens the hidden and locked list (SPEC v14 rule 15); shown only while there is one. Not in View mode: the editing cluster holds it. */
function HiddenButton() {
  const doc = useHouse((s) => s.doc)
  const count = useMemo(() => listFlagged(doc).length, [doc])
  const { open, setOpen, root } = usePopover()
  useEffect(() => {
    if (count === 0) setOpen(false)
  }, [count, setOpen])
  if (count === 0) return null
  return (
    <div className="popover-anchor" ref={root}>
      <button
        type="button"
        className="icon-button cutaway-button"
        aria-label="Hidden and locked"
        aria-expanded={open}
        title="Hidden and locked objects: show or unlock them"
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true">Hidden {count}</span>
      </button>
      {open && <HiddenList onClose={() => setOpen(false)} />}
    </div>
  )
}

/** Opens the Projects menu (SPEC v22 P4). With the file buttons, so not in View mode; ?ref= mode has no HUD at all. */
function ProjectsButton() {
  const { open, setOpen, root } = usePopover()
  return (
    <div className="popover-anchor" ref={root}>
      <button
        type="button"
        className="icon-button"
        aria-label="Projects"
        aria-expanded={open}
        title="Projects: open, new, rename, duplicate, delete"
        onClick={() => setOpen(!open)}
      >
        {projectsIcon}
      </button>
      {open && <ProjectsPanel onClose={() => setOpen(false)} />}
    </div>
  )
}

const CLEAR_QUESTION = 'Clear the lot? Everything on every level goes. Undo brings it back.'

function FileButtons() {
  const lotEmpty = useHouse((s) => isLotEmpty(s.doc))
  const picker = useRef<HTMLInputElement>(null)
  const onPick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Cleared so that picking the same file again fires another change.
    event.target.value = ''
    if (file) void importFile(file)
  }
  return (
    <div className="cluster-group">
      <ProjectsButton />
      <button type="button" className="icon-button" aria-label="Export house" title="Export house.json" onClick={exportDoc}>
        {exportIcon}
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Import house"
        title="Import a house file, as a new project"
        onClick={() => picker.current?.click()}
      >
        {importIcon}
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Clear the lot"
        title="Clear the lot"
        disabled={lotEmpty}
        onClick={() => {
          if (window.confirm(CLEAR_QUESTION)) useHouse.getState().clearLot()
        }}
      >
        {bulldozeIcon}
      </button>
      <input ref={picker} type="file" accept=".json,application/json" onChange={onPick} hidden />
    </div>
  )
}

const top = measured('top')

export function ActionCluster() {
  const viewing = useUI((s) => s.viewing !== null)
  if (viewing) {
    return (
      <div ref={top} className="cluster glass" role="group" aria-label="View mode">
        <ViewingButtons />
      </div>
    )
  }
  return (
    <div ref={top} className="cluster glass" role="group" aria-label="Edit, history, view and file">
      <EditButton />
      <HistoryButtons />
      <ViewButtons />
      <div className="cluster-group">
        <PartsButton />
        <HiddenButton />
      </div>
      <FileButtons />
    </div>
  )
}
