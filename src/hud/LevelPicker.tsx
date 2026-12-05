// The storey stack: top level at the top, "+" above it. A level's button makes it active;
// the active level's button opens its card (height, delete). PageUp/PageDown also switch.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { LEVEL_HEIGHT_MAX, LEVEL_HEIGHT_MIN, LEVEL_HEIGHT_STEP, MAX_LEVELS } from '../core/constants'
import { addLevel, deleteLevel, levelName, setLevelHeight, useActiveLevel } from '../core/levels'
import { useHouse } from '../core/store'
import type { Id } from '../core/types'
import { useUI } from '../core/ui'
import { OptionButton, OptionGroup, Stepper } from './controls'

/** Which panel is open, and for which active level; it closes itself when the active level changes. */
interface Open {
  panel: 'card' | 'add'
  levelId: Id
}

function LevelCard({ id, onDeleted }: { id: Id; onDeleted: () => void }) {
  const name = useHouse((s) => levelName(s.doc, id))
  const { index, height } = useActiveLevel()
  return (
    <section className="level-card" aria-label={`${name} options`}>
      <h2>{name}</h2>
      <OptionGroup label="Wall height">
        <Stepper
          label="Wall height"
          text={`${height.toFixed(1)} m`}
          atMin={height <= LEVEL_HEIGHT_MIN}
          atMax={height >= LEVEL_HEIGHT_MAX}
          onStep={(direction) => setLevelHeight(id, height + direction * LEVEL_HEIGHT_STEP)}
        />
      </OptionGroup>
      <button
        type="button"
        className="option-button level-delete"
        disabled={index === 0}
        title={index === 0 ? 'The ground level stays' : undefined}
        onClick={() => {
          deleteLevel(id)
          // Closed for good, so an undo that brings the level back does not bring the card back too.
          onDeleted()
        }}
      >
        Delete level
      </button>
    </section>
  )
}

function AddCard({ onDone }: { onDone: () => void }) {
  const add = (copyWalls: boolean) => {
    addLevel(copyWalls)
    onDone()
  }
  return (
    <section className="level-card" aria-label="Add level">
      <h2>Add level</h2>
      <div className="option-row">
        <OptionButton selected={false} onClick={() => add(false)}>
          Empty
        </OptionButton>
        <OptionButton selected={false} onClick={() => add(true)}>
          Copy walls from below
        </OptionButton>
      </div>
    </section>
  )
}

export function LevelPicker() {
  const ids = useHouse(useShallow((s) => s.doc.levels.map((level) => level.id)))
  const active = useActiveLevel()
  const [open, setOpen] = useState<Open | null>(null)
  const panel = open?.levelId === active.id ? open.panel : null
  const root = useRef<HTMLDivElement>(null)

  // A press anywhere else closes the open panel.
  useEffect(() => {
    if (!panel) return
    const onDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(null)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [panel])

  const toggle = (next: Open['panel']) => setOpen(panel === next ? null : { panel: next, levelId: active.id })
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && panel) {
      // Escape closes the panel here; it must not also reach the active tool.
      event.stopPropagation()
      setOpen(null)
    }
  }
  const full = ids.length >= MAX_LEVELS

  return (
    <div className="level-picker" ref={root} onKeyDown={onKeyDown}>
      <nav className="level-stack glass" aria-label="Levels">
        <button
          type="button"
          className="icon-button level-button"
          aria-label="Add level"
          aria-expanded={panel === 'add'}
          disabled={full}
          title={full ? `A house has at most ${MAX_LEVELS} levels` : 'Add a level on top'}
          onClick={() => toggle('add')}
        >
          +
        </button>
        {ids
          .map((id, index) => {
            const isActive = id === active.id
            const name = index === 0 ? 'Ground' : `Level ${index}`
            return (
              <button
                key={id}
                type="button"
                className="icon-button level-button"
                aria-label={name}
                aria-pressed={isActive}
                aria-expanded={isActive ? panel === 'card' : undefined}
                title={isActive ? `${name}: click for height and delete` : `${name} (PageUp / PageDown)`}
                onClick={() => (isActive ? toggle('card') : useUI.getState().setActiveLevel(id))}
              >
                {index === 0 ? 'G' : index}
              </button>
            )
          })
          .reverse()}
      </nav>
      {panel === 'card' && <LevelCard id={active.id} onDeleted={() => setOpen(null)} />}
      {panel === 'add' && <AddCard onDone={() => setOpen(null)} />}
    </div>
  )
}
