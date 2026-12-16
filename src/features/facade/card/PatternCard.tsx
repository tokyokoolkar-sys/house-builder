// v36 (SPEC v36 rules 10–12): the facade part of the wall card. The picker (None, then the presets by group), the hint
// lines, and for a pattern layer its card: fit, joints, offsets, openings, band, gap, "Edit cell", the rule stack and
// the counts line. Every change is one undo step (facadeEdit).
import { useEffect, useMemo, useState } from 'react'
import { FACADE, FACADE_PATTERN as L } from '../../../core/constants'
import { useHouse } from '../../../core/store'
import type { FacadePattern, Side, Wall } from '../../../core/types'
import { arcOf } from '../../walls/arc'
import { useCellEditor } from '../editorStore'
import {
  editPattern,
  PATTERN_NUMBER_LABELS,
  setFacadeKind,
  setFacadeNumber,
  setFacadePreset,
  startingBand,
  withAtOpenings,
  withBand,
  withBandEdge,
  withFit,
  withNumber,
  type PatternBand,
  type PatternChange,
  type PatternNumber,
} from '../facadeEdit'
import type { PatternFace } from '../pattern/drivers'
import { CardNumber, CardRow, Segmented } from './fields'
import { metres, plain } from './fieldSession'
import { facadeHints } from './hints'
import { countsText, countWarnings, faceKey, patternCounts, wallPatternFace } from './patternFace'
import { setCardFace } from './placingStore'
import { PRESET_GROUPS, PRESETS, presetOf } from './presets'
import { RuleStack } from './RuleStack'
import './pattern.css'

/** The facade picker for one side (rule 10): the current choice, opening onto None and every preset by group. */
export function FacadePicker({ wall, side, label }: { wall: Wall; side: Side; label: string }) {
  const [open, setOpen] = useState(false)
  const facade = wall.facade?.[side]
  const current = presetOf(facade)
  const name = !facade ? 'None' : (current?.name ?? 'Pattern')
  const pick = (preset: string | null) => {
    setOpen(false)
    if (preset === null) setFacadeKind(wall.id, side, null)
    else setFacadePreset(wall.id, side, preset)
  }
  return (
    <div className="pc-picker">
      <span className="pc-row-label">{label}</span>
      <button type="button" className="pc-picker-button" aria-expanded={open} aria-label={`${label}: ${name}`} onClick={() => setOpen(!open)}>
        <span className="pc-picker-group">{facade ? (current?.group ?? 'Custom') : 'No layer'}</span>
        <span className="pc-picker-name">{name}</span>
        <span className="pc-chevron" aria-hidden="true">
          ▾
        </span>
      </button>
      {open ? (
        <div
          className="pc-picker-panel"
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return
            event.stopPropagation()
            setOpen(false)
          }}
        >
          <button type="button" className="pc-choice pc-none" aria-pressed={!facade} onClick={() => pick(null)}>
            None
          </button>
          {PRESET_GROUPS.map((group) => (
            <div key={group} className="pc-picker-section" role="group" aria-label={group}>
              <span className="pc-group-label">{group}</span>
              <div className="pc-picker-grid">
                {PRESETS.filter((preset) => preset.group === group).map((preset) => (
                  <button key={preset.name} type="button" className="pc-choice" aria-pressed={preset === current} onClick={() => pick(preset.name)}>
                    {preset.name}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}

/** The face's compass point and any soft hint for its layer (rule 12). */
export function FacadeHintLines({ wall, side }: { wall: Wall; side: Side }) {
  const site = useHouse((s) => s.doc.site)
  const facade = wall.facade?.[side]
  if (!facade) return null
  const { compass, lines } = facadeHints(facade, wall, side, site)
  return (
    <div className="pc-hints">
      <span className="pc-compass" title="The way this face looks, from the site's north">
        Faces {compass}
      </span>
      {lines.map((line) => (
        <p key={line} className="pc-hint">
          {line}
        </p>
      ))}
    </div>
  )
}

const STAGGERS: [number, string][] = [
  [0, '0'],
  [0.25, '¼'],
  [0.5, '½'],
]

/** A row or column offset: quick 0, ¼, ½ and a typed fraction. */
function Stagger({ name, value, onCommit }: { name: string; value: number; onCommit: (value: number) => void }) {
  return (
    <div className="pc-stagger">
      {STAGGERS.map(([pick, text]) => (
        <button key={pick} type="button" className="pc-quick" aria-pressed={Math.abs(value - pick) < 1e-9} aria-label={`${name} ${text}`} onClick={() => onCommit(pick)}>
          {text}
        </button>
      ))}
      <CardNumber bare label={name} value={value} rule={{ ...L.stagger, step: 0.05 }} format={plain(2)} onCommit={onCommit} />
    </div>
  )
}

const BAND_EDGES: [keyof PatternBand, string][] = [
  ['x0', 'From'],
  ['x1', 'To'],
  ['y0', 'Bottom'],
  ['y1', 'Top'],
]
const FACE_POSITION = { min: -100, max: 100, step: 0.01 }

function PatternControls({ wall, side, pattern, face }: { wall: Wall; side: Side; pattern: FacadePattern; face: PatternFace }) {
  const gap = wall.facade?.[side]?.gap ?? FACADE.gap.default
  const set = (label: string, change: PatternChange) => editPattern(wall.id, side, label, change)
  const number = (key: PatternNumber) => (value: number) => set(PATTERN_NUMBER_LABELS[key], withNumber(key, value))
  const parts = pattern.cell.parts.length
  return (
    <>
      <button type="button" className="pc-edit-cell" onClick={() => useCellEditor.getState().open({ kind: 'wall', wallId: wall.id, side })}>
        <span>Edit cell</span>
        <span className="pc-meta">{`${parts} ${parts === 1 ? 'part' : 'parts'} · ${pattern.cell.w.toFixed(3)} × ${pattern.cell.h.toFixed(3)} m`}</span>
      </button>
      <CardRow label="Fit">
        <Segmented
          label="Fit"
          value={pattern.fit}
          options={[
            ['fixed', 'Fixed size'],
            ['stretch', 'Stretch to fit'],
            ['count', 'Count'],
          ]}
          onChange={(fit) => set('Facade fit', withFit(fit))}
        />
        {pattern.fit === 'count' ? (
          <>
            <CardNumber label="Across" value={pattern.countX} rule={{ ...L.count, step: 1 }} format={String} onCommit={number('countX')} />
            <CardNumber label="Up" value={pattern.countY} rule={{ ...L.count, step: 1 }} format={String} onCommit={number('countY')} />
          </>
        ) : null}
      </CardRow>
      <CardRow label="Joints">
        <CardNumber label="Across" value={pattern.jointX} rule={{ ...L.joint, step: 0.005 }} format={metres(3)} onCommit={number('jointX')} />
        <CardNumber label="Up" value={pattern.jointY} rule={{ ...L.joint, step: 0.005 }} format={metres(3)} onCommit={number('jointY')} />
      </CardRow>
      <CardRow label="Row offset">
        <Stagger name="Row offset" value={pattern.rowOffset} onCommit={number('rowOffset')} />
      </CardRow>
      <CardRow label="Column offset">
        <Stagger name="Column offset" value={pattern.colOffset} onCommit={number('colOffset')} />
      </CardRow>
      <CardRow label="Start">
        <CardNumber label="Across" value={pattern.offsetX} rule={{ ...L.offset, step: 0.01 }} format={metres(2)} onCommit={number('offsetX')} />
        <CardNumber label="Up" value={pattern.offsetY} rule={{ ...L.offset, step: 0.01 }} format={metres(2)} onCommit={number('offsetY')} />
      </CardRow>
      <CardRow label="At openings">
        <Segmented
          label="At openings"
          value={pattern.atOpenings}
          options={[
            ['skip', 'Skip'],
            ['cut', 'Cut'],
          ]}
          onChange={(at) => set('Facade at openings', withAtOpenings(at))}
        />
      </CardRow>
      <CardRow label="Band">
        <Segmented
          label="Band"
          value={pattern.band ? 'band' : 'whole'}
          options={[
            ['whole', 'Whole face'],
            ['band', 'Band'],
          ]}
          onChange={(to) => set('Facade band', withBand(to === 'band' ? startingBand(face) : null))}
        />
        {pattern.band
          ? BAND_EDGES.map(([edge, text]) => (
              <CardNumber
                key={edge}
                label={text}
                value={pattern.band![edge]}
                rule={FACE_POSITION}
                format={metres(2)}
                onCommit={(value) => set('Facade band', withBandEdge(edge, value))}
              />
            ))
          : null}
      </CardRow>
      <CardRow label="Gap">
        <CardNumber bare label="Gap" value={gap} rule={{ min: FACADE.gap.min, max: FACADE.gap.max, step: 0.01 }} format={metres(2)} onCommit={(value) => setFacadeNumber(wall.id, side, 'gap', value)} />
      </CardRow>
      <RuleStack wallId={wall.id} side={side} pattern={pattern} face={face} />
    </>
  )
}

/** A pattern layer's card (rule 11). Greyed on a curved wall, where the layer is not drawn. */
export function PatternCard({ wall, side }: { wall: Wall; side: Side }) {
  const doc = useHouse((s) => s.doc)
  const pattern = wall.facade?.[side]?.pattern
  // The face's handles show while this card is open.
  useEffect(() => {
    setCardFace({ wallId: wall.id, side })
    return () => setCardFace(null)
  }, [wall.id, side])
  const key = faceKey(wallPatternFace(doc, wall))
  const face = useMemo(() => JSON.parse(key) as PatternFace, [key])
  const counts = useMemo(() => (pattern ? patternCounts(pattern, face) : null), [pattern, face])
  if (!pattern) return null
  const curved = Boolean(arcOf(wall))
  return (
    <div className="pattern-card">
      {curved ? <p className="pc-warn">Straight walls only</p> : null}
      <fieldset className="pc-body" disabled={curved}>
        <PatternControls wall={wall} side={side} pattern={pattern} face={face} />
      </fieldset>
      {counts && !curved ? (
        <div className="pc-counts" role="status">
          <span>{countsText(counts)}</span>
          {countWarnings(counts).map((warning) => (
            <p key={warning} className="pc-warn">
              {warning}
            </p>
          ))}
        </div>
      ) : null}
    </div>
  )
}
