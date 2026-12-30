// The storeys (SPEC v57 rule 31): "+ Storey", then their names from the top down. A press on one makes it the one in view; on the lit one it
// opens its card (height, where it starts, delete). PageUp/PageDown also switch. Where a storey starts is in the card and the tooltip.
import { useCallback, useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { LEVEL_HEIGHT_MAX, LEVEL_HEIGHT_MIN, LEVEL_HEIGHT_STEP, MAX_LEVELS } from '../core/constants'
import {
  addLevel,
  addLevelAbove,
  addLevelAboveProblem,
  deleteLevel,
  LEVEL_BASE_STEP,
  levelBase,
  levelBaseRange,
  levelName,
  setLevelBase,
  setLevelHeight,
  storeyName,
  useActiveLevel,
} from '../core/levels'
import { useHouse } from '../core/store'
import type { HouseDoc, Id } from '../core/types'
import { useUI } from '../core/ui'
import { isLocked, type VisKind } from '../core/visibility'
import { measured } from '../features/bar/barLayout'
import { useLeaving } from '../features/bar/leaving'
import { SlabEdgeRow } from '../features/floors/SlabEdgeRow'
import { METRE_STEPS } from '../scene/arrowMath'
import { NumberField, OptionGroup } from './controls'
import { setLevelPanel, useLevelCard, type OpenPanel } from './levelCardStore'
import './topBar.css'

const place = measured('levels')

/** Where a storey starts: "starts at +3.2 m"; the ground has none. */
const startsAt = (index: number, base: number): string => (index === 0 ? '' : `, starts at +${Number(base.toFixed(2))} m`)

/** "Starts at" (v13 rule 6): the level's base in 0.05 steps, "+1.50 m"; the ground has none. */
function StartsAt({ id }: { id: Id }) {
  const { base } = useActiveLevel()
  const range = useHouse(useShallow((s) => levelBaseRange(s.doc, id)))
  if (!range) return null
  // An empty range still takes a value: setLevelBase then says why nothing is allowed.
  const rule = { min: Math.min(range[0], base), max: Math.max(range[1], base), step: LEVEL_BASE_STEP }
  return (
    <OptionGroup label="Starts at">
      <NumberField
        label="Starts at"
        value={base}
        rule={rule}
        format={(value) => `+${value.toFixed(2)} m`}
        onCommit={(value) => setLevelBase(id, value)}
        onStep={(direction) => setLevelBase(id, base + direction * LEVEL_BASE_STEP)}
      />
    </OptionGroup>
  )
}

/**
 * How many locked objects stand on a level (SPEC v14 rule 14). A locked repeat counts each of its members there, since
 * each one is locked through it; an opening or an attached shape counts with its wall, as isLocked gives it.
 */
function levelLockedCount(doc: HouseDoc, id: Id): number {
  const groups: [VisKind, Record<Id, { id: Id; levelId: Id }>][] = [
    ['wall', doc.walls],
    ['floor', doc.floors],
    ['void', doc.voids],
    ['roof', doc.roofs],
    ['column', doc.columns],
    ['stair', doc.stairs],
    ['shape', doc.shapes],
    // v18: railings were missing; furniture is new.
    ['railing', doc.railings],
    ['furniture', doc.furniture],
  ]
  let count = 0
  for (const [kind, items] of groups) {
    for (const thing of Object.values(items)) if (thing.levelId === id && isLocked(doc, kind, thing)) count++
  }
  for (const opening of Object.values(doc.openings)) {
    if (doc.walls[opening.wallId]?.levelId === id && isLocked(doc, 'opening', opening)) count++
  }
  return count
}

/** Why the button over it is grey: a tooltip does not open on one. */
const Why = ({ children }: { children: ReactNode }) => <p className="level-why">{children}</p>

/** The button of the storey in view. One just added has none yet: then the one that was lit. */
const levelButton = () =>
  document.querySelector<HTMLElement>(`.level-stack [data-level="${useUI.getState().activeLevelId}"]`) ?? document.querySelector<HTMLElement>('.level-stack [aria-pressed="true"]')

function LevelCard({ id, onDeleted }: { id: Id; onDeleted: () => void }) {
  const card = useRef<HTMLElement>(null)
  useLeaving(card, levelButton)
  const name = useHouse((s) => levelName(s.doc, id))
  const { index, height } = useActiveLevel()
  // Why "Add storey above" is refused here, or null when it can be used (SPEC v14 rule 18).
  const addProblem = useHouse((s) => addLevelAboveProblem(s.doc, id))
  const locked = useHouse((s) => levelLockedCount(s.doc, id))
  return (
    <section className="level-card" ref={card} aria-label={`${name} options`}>
      <h2>{name}</h2>
      <OptionGroup label="Wall height">
        <NumberField
          label="Wall height"
          value={height}
          rule={{ min: LEVEL_HEIGHT_MIN, max: LEVEL_HEIGHT_MAX, step: METRE_STEPS.step }}
          format={(value) => `${Number(value.toFixed(2))} m`}
          onCommit={(value) => setLevelHeight(id, value)}
          onStep={(direction) => setLevelHeight(id, height + direction * LEVEL_HEIGHT_STEP)}
        />
      </OptionGroup>
      <StartsAt id={id} />
      <SlabEdgeRow levelId={id} />
      <button
        type="button"
        className="option-button level-add-above"
        disabled={addProblem !== null}
        title={addProblem ?? 'Add a storey between this one and the storey above'}
        onClick={() => {
          setLevelPanel(null)
          addLevelAbove(id)
        }}
      >
        Add storey above
      </button>
      {addProblem ? <Why>{addProblem}</Why> : null}
      <button
        type="button"
        className="option-button level-delete"
        disabled={index === 0}
        onClick={() => {
          deleteLevel(id)
          // Closed for good, so an undo that brings the level back does not bring the card back too.
          onDeleted()
        }}
      >
        {locked > 0 ? `Delete storey · ${locked} locked` : 'Delete storey'}
      </button>
      {index === 0 ? <Why>The ground stays</Why> : null}
    </section>
  )
}

export function LevelPicker() {
  const ids = useHouse(useShallow((s) => s.doc.levels.map((level) => level.id)))
  const bases = useHouse(useShallow((s) => s.doc.levels.map((level) => levelBase(s.doc, level.id))))
  const active = useActiveLevel()
  const open = useLevelCard((s) => s.open)
  const panel = open?.levelId === active.id ? open.panel : null
  const root = useRef<HTMLDivElement>(null)
  // The bar beside a selected thing keeps clear of it (SPEC v55 rule 37).
  const levels = useCallback((element: HTMLDivElement | null) => {
    root.current = element
    return place(element)
  }, [])

  // A press anywhere else closes the open panel.
  useEffect(() => {
    if (!panel) return
    const onDown = (event: PointerEvent) => {
      // A press on the level arrow (over the scene) belongs to the card it adjusts.
      if (useLevelCard.getState().held) return
      const target = event.target as Element
      // v57: and so does its number, which is typed in.
      if (!root.current?.contains(target) && !target.closest?.('.handle-numbers')) setLevelPanel(null)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [panel])

  const toggle = (next: OpenPanel['panel']) => setLevelPanel(panel === next ? null : { panel: next, levelId: active.id })
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && panel) {
      // Escape closes the panel here; it must not also reach the active tool.
      event.stopPropagation()
      setLevelPanel(null)
    }
  }
  const full = ids.length >= MAX_LEVELS

  return (
    <div className="level-picker" ref={levels} onKeyDown={onKeyDown}>
      <nav className="level-stack" aria-label="Storeys">
        <button
          type="button"
          className="level-button"
          disabled={full}
          title={full ? `A house has at most ${MAX_LEVELS} storeys` : 'Add an empty storey on top'}
          onClick={() => {
            setLevelPanel(null)
            addLevel()
          }}
        >
          + Storey
        </button>
        {full ? <Why>{MAX_LEVELS} at most</Why> : null}
        {ids
          .map((id, index) => {
            const isActive = id === active.id
            const name = storeyName(index)
            const where = startsAt(index, bases[index])
            return (
              <button
                key={id}
                type="button"
                className="level-button"
                data-level={id}
                aria-pressed={isActive}
                aria-expanded={isActive ? panel === 'card' : undefined}
                title={isActive ? `${name}${where}: press for height, start and delete` : `${name}${where} (PageUp / PageDown)`}
                onClick={() => (isActive ? toggle('card') : useUI.getState().setActiveLevel(id))}
              >
                {name}
              </button>
            )
          })
          .reverse()}
      </nav>
      {panel === 'card' && <LevelCard id={active.id} onDeleted={() => setLevelPanel(null)} />}
    </div>
  )
}
