// v57 (SPEC v57 rules 27 and 32): the top bar, in words: what was done, Measure, the camera, and three words that each open one panel under it.
// Edit mode has no button (rule 17). In View mode it has the camera, the way out, the roofs and the blur.
import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { useProjects } from '../core/projects'
import { useHouse } from '../core/store'
import type { CameraMode, CutawayMode } from '../core/types'
import { useUI } from '../core/ui'
import { measured } from '../features/bar/barLayout'
import { pressName, useBar } from '../features/bar/barStore'
import { Sideways } from '../features/bar/Sideways'
import { ImagePanel } from '../features/refimage/ImagePanel'
import { chooseCameraMode } from '../features/view/cameraMode'
import { toggleView, toggleViewRoofs } from '../features/view/view'
import { BlurRows } from './BlurRows'
import { DisplayPanel } from './DisplayPanel'
import { escapeCloses, outsidePress } from './listDismiss'
import { ProjectsPanel } from './ProjectsPanel'
import { TopPanel } from './TopPanel'
import { WallsPanel } from './WallsPanel'
import './topBar.css'

type Opens = 'walls' | 'display' | 'picture' | 'projects' | 'blur'

const place = measured('top')

/** A box one types in has an Escape of its own: it puts back what stood there. */
const TYPED_IN = 'input:not([type="range"], [type="checkbox"], [type="file"])'

/** The panel that is open, one at a time. A press elsewhere closes it, and so does Escape, before anything else hears that. */
function useOpen() {
  const [open, setOpen] = useState<Opens | null>(null)
  const root = useRef<HTMLDivElement | null>(null)
  const bar = useCallback((element: HTMLDivElement | null) => {
    root.current = element
    return place(element)
  }, [])
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(null)
    const press = (event: PointerEvent) => {
      if (outsidePress(root.current, event.target)) close()
    }
    const key = (event: KeyboardEvent) => {
      if (!(event.target as Element | null)?.matches?.(TYPED_IN)) escapeCloses(event, close)
    }
    // The reference picture is Plan's: its panel does not wait for one to come back to it.
    const stop = open === 'picture' ? useUI.subscribe(({ cameraMode }) => cameraMode !== 'plan' && close()) : undefined
    document.addEventListener('pointerdown', press)
    window.addEventListener('keydown', key, true)
    return () => {
      stop?.()
      document.removeEventListener('pointerdown', press)
      window.removeEventListener('keydown', key, true)
    }
  }, [open])
  return { open, setOpen, bar }
}

interface WordProps {
  children: string
  title: string
  /** what it switches is on */
  lit?: boolean
  /** its panel is there; undefined for one that opens none */
  open?: boolean
  disabled?: boolean
  onClick: (event: MouseEvent) => void
}

function Word({ children, title, lit, open, disabled, onClick }: WordProps) {
  return (
    <button type="button" className="top-word" aria-pressed={lit} aria-expanded={open} data-opens={open === undefined ? undefined : children} title={title} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  )
}

function History() {
  const canUndo = useHouse((s) => s.canUndo)
  const canRedo = useHouse((s) => s.canRedo)
  return (
    <>
      <Word title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={() => useHouse.getState().undo()}>
        Undo
      </Word>
      <Word title="Redo (Ctrl+Y)" disabled={!canRedo} onClick={() => useHouse.getState().redo()}>
        Redo
      </Word>
    </>
  )
}

/** v57 (SPEC v57 rule 1): Measure is no part of a house and so not in the row. */
function MeasureWord() {
  const measuring = useBar((s) => s.part === 'measure')
  return (
    <Word title="Measure between two points (M)" lit={measuring} onClick={(event) => pressName('measure', event.detail)}>
      Measure
    </Word>
  )
}

const CAMERAS: readonly { mode: CameraMode; name: string; title: string }[] = [
  { mode: 'orbit', name: 'Orbit', title: 'Orbit: turn round the house and build' },
  { mode: 'plan', name: 'Plan', title: 'Plan: look straight down and build (T)' },
  { mode: 'elevation', name: 'Elevation', title: 'Elevation: the house from one side, to look at' },
  { mode: 'walk', name: 'Walk', title: 'Walk: stand inside the house and walk round it' },
]

/** The camera modes (SPEC v14 rule 3): Orbit and Plan edit, Elevation and Walk take you into View mode. */
function Cameras() {
  const now = useUI((s) => s.cameraMode)
  return CAMERAS.map(({ mode, name, title }) => (
    <Word key={mode} title={title} lit={now === mode} onClick={() => chooseCameraMode(mode)}>
      {name}
    </Word>
  ))
}

const Gap = () => <span className="top-gap" aria-hidden="true" />

function Bar({ label, bar, words, children }: { label: string; bar: (element: HTMLDivElement | null) => void; words: ReactNode; children: ReactNode }) {
  const camera = useUI((s) => s.cameraMode)
  return (
    <div ref={bar} className="top-bar">
      <Sideways role="group" label={label} lit={camera}>
        {words}
      </Sideways>
      {children}
    </div>
  )
}

const CUTAWAY_NAMES: Record<CutawayMode, string> = { up: 'walls up', roofOff: 'roofs off', cutaway: 'cutaway', down: 'walls down' }

function EditingBar() {
  const { open, setOpen, bar } = useOpen()
  const cutaway = useUI((s) => s.cutaway)
  // A picture is kept with its project (DisplayPanel).
  const project = useProjects((s) => s.openId !== null)
  const toggle = (next: Opens) => setOpen(open === next ? null : next)
  const close = () => setOpen(null)
  const display = open === 'display' || open === 'picture'
  return (
    <Bar
      label="Undo, camera, view and projects"
      bar={bar}
      words={
        <>
          <History />
          <MeasureWord />
          <Gap />
          <Cameras />
          <Gap />
          <Word title={`Walls: ${CUTAWAY_NAMES[cutaway]} (C goes round)`} open={open === 'walls'} onClick={() => toggle('walls')}>
            Walls
          </Word>
          <Word title="Display: what shows, light, look, blur, View mode, hidden and locked" open={display} onClick={() => (display ? close() : setOpen('display'))}>
            Display
          </Word>
          <Word title="Projects: open, new, export, import, clear the lot" open={open === 'projects'} onClick={() => toggle('projects')}>
            Projects
          </Word>
        </>
      }
    >
      {open === 'walls' ? <WallsPanel /> : null}
      {open === 'display' ? <DisplayPanel onPicture={() => setOpen('picture')} /> : null}
      {open === 'picture' && project ? <ImagePanel onBack={() => setOpen('display')} onClose={close} /> : null}
      {open === 'projects' ? <ProjectsPanel onClose={close} /> : null}
    </Bar>
  )
}

/** All that View mode's top bar holds (SPEC v8.1 Q6). */
function ViewingBar() {
  const { open, setOpen, bar } = useOpen()
  const roofs = useUI((s) => s.viewing?.roofs ?? true)
  const blur = useUI((s) => s.focusBlur)
  return (
    <Bar
      label="View mode"
      bar={bar}
      words={
        <>
          <Cameras />
          <Gap />
          <Word title="Leave View mode (V)" lit onClick={toggleView}>
            View mode
          </Word>
          <Word title="Show the roofs" lit={roofs} onClick={toggleViewRoofs}>
            Roofs
          </Word>
          <Word title="Blur: on, off and strength (B)" lit={blur} open={open === 'blur'} onClick={() => setOpen(open === 'blur' ? null : 'blur')}>
            Blur
          </Word>
        </>
      }
    >
      {open === 'blur' ? (
        <TopPanel label="Blur">
          <BlurRows />
        </TopPanel>
      ) : null}
    </Bar>
  )
}

export function TopBar() {
  return useUI((s) => s.viewing !== null) ? <ViewingBar /> : <EditingBar />
}
