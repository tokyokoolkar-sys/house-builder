// v36 (SPEC v36 rules 10–12): the facade part of the wall card. The picker (None, then the presets by group), the hint
// lines, and for a pattern layer its card: fit, joints, offsets, openings, band, gap, "Edit cell", the rule stack and
// the counts line. Every change is one undo step (facadeEdit). v36 rule 14: the same card serves a screen railing, its
// host; a screen takes only pattern presets, has no gap (its cells stand centred), no openings and no compass point
// (it faces both ways).
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { FACADE, FACADE_PATTERN as L } from '../../../core/constants'
import { useHouse } from '../../../core/store'
import type { FacadePattern } from '../../../core/types'
import { arcOf } from '../../walls/arc'
import {
  editPattern,
  PATTERN_NUMBER_LABELS,
  setFacadeKind,
  setFacadeNumber,
  setHostPreset,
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
import { hostFace, hostKey, hostLayer, hostPresetGroups, hostTakesNone, hostWindows, type PatternHost } from './patternHost'
import { buildHints, CORNER_HINT, facadeHints, screenCurveHints } from './hints'
import { insideCorner, wrapDrawOf } from '../wrap/wrapLayout'
import { unwrapFace, wrapFace, wrapPlan } from '../wrap/switch'
import { countsText, countWarnings, faceKey, patternCounts } from './patternFace'
import { openCellEditor, setCardFace } from './placingStore'
import { PRESETS, presetOf } from './presets'
import { RuleStack } from './RuleStack'
import './pattern.css'

/** Every preset by group, and None for a wall's side. */
export function FacadeChoices({ host, onPicked }: { host: PatternHost; onPicked: () => void }) {
  const facade = useHouse((s) => hostLayer(s.doc, host))
  const current = presetOf(facade)
  const pick = (preset: string | null) => {
    onPicked()
    if (preset !== null) setHostPreset(host, preset)
    else if (host.kind === 'wall') setFacadeKind(host.wallId, host.side, null)
  }
  return (
    <div className="pc-picker-panel">
      {!hostTakesNone(host) ? null : (
        <button type="button" className="pc-choice pc-none" aria-pressed={!facade} onClick={() => pick(null)}>
          None
        </button>
      )}
      {hostPresetGroups(host).map((group) => (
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
  )
}

/**
 * The facade picker for one host (rule 10): the current choice, opening onto None and every preset by group. A screen
 * (rule 14) is offered its patterns only: no None (it is its pattern) and no old kinds (they need a wall).
 */
export function FacadePicker({ host, label }: { host: PatternHost; label: string }) {
  const [open, setOpen] = useState(false)
  const facade = useHouse((s) => hostLayer(s.doc, host))
  const current = presetOf(facade)
  const name = current?.name ?? 'Pattern'
  // v57 (SPEC v57 rule 21): with no pattern yet there is nothing to show but what it can be, one press away.
  if (!facade) return <FacadeChoices host={host} onPicked={() => setOpen(false)} />
  return (
    <div
      className="pc-picker"
      onKeyDown={(event) => {
        // Esc closes the open list, not the card.
        if (event.key !== 'Escape' || !open) return
        event.stopPropagation()
        setOpen(false)
      }}
    >
      <span className="pc-row-label">{label}</span>
      <button type="button" className="pc-picker-button" aria-expanded={open} aria-label={`${label}: ${name}`} onClick={() => setOpen(!open)}>
        <span className="pc-picker-group">{current?.group ?? 'Custom'}</span>
        <span className="pc-picker-name">{name}</span>
        <span className="pc-chevron" aria-hidden="true">
          ▾
        </span>
      </button>
      {open ? (
        <FacadeChoices host={host} onPicked={() => setOpen(false)} />
      ) : null}
    </div>
  )
}

/** The face's compass point and any soft hint for its layer (rule 12). A screen faces both ways: its build hints only. */
export function FacadeHintLines({ host }: { host: PatternHost }) {
  const site = useHouse((s) => s.doc.site)
  const facade = useHouse((s) => hostLayer(s.doc, host))
  const wall = useHouse((s) => (host.kind === 'wall' ? s.doc.walls[host.wallId] : undefined))
  const nodes = useHouse((s) => (host.kind === 'railing' ? s.doc.railings[host.railingId]?.nodes : undefined))
  // v38: a wrap round an inside corner says its cells meet there.
  const corner = useHouse((s) => {
    const draw = host.kind === 'wall' ? wrapDrawOf(s.doc, host.wallId, host.side) : null
    return draw ? insideCorner(draw.layout) : false
  })
  if (!facade) return null
  const { compass, lines: own } =
    host.kind === 'wall' && wall
      ? facadeHints(facade, wall, host.side, site)
      : { compass: null, lines: facade.pattern ? [...buildHints(facade.pattern), ...(nodes ? screenCurveHints(facade.pattern, nodes) : [])] : [] }
  const lines = corner ? [...own, CORNER_HINT] : own
  if (compass === null && !lines.length) return null
  return (
    <div className="pc-hints">
      {compass === null ? null : (
        <span className="pc-compass" title="The way this face looks, from the site's north">
          Faces {compass}
        </span>
      )}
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

function PatternNumbers({ host, pattern, face }: { host: PatternHost; pattern: FacadePattern; face: PatternFace }) {
  const gap = useHouse((s) => hostLayer(s.doc, host)?.gap ?? FACADE.gap.default)
  // A screen's cells stand centred on its line, and it has no openings: no gap, no "At openings" (rule 14).
  const wall = host.kind === 'wall' ? host : null
  const set = (label: string, change: PatternChange) => editPattern(host, label, change)
  const number = (key: PatternNumber) => (value: number) => set(PATTERN_NUMBER_LABELS[key], withNumber(key, value))
  const parts = pattern.cell.parts.length
  return (
    <>
      <button type="button" className="pc-edit-cell" onClick={() => openCellEditor(host)}>
        <span>Edit cell</span>
        <span className="pc-meta">{`${parts} ${parts === 1 ? 'part' : 'parts'} · ${pattern.cell.w.toFixed(3)} × ${pattern.cell.h.toFixed(3)} m`}</span>
      </button>
      <CardRow label="Fit">
        <Segmented
          label="Fit"
          value={pattern.fit}
          options={[
            ['fixed', FITS.fixed],
            ['stretch', FITS.stretch],
            ['count', FITS.count],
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
      {wall ? (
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
      ) : null}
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
      {wall ? (
        <CardRow label="Gap">
          <CardNumber bare label="Gap" value={gap} rule={{ min: FACADE.gap.min, max: FACADE.gap.max, step: 0.01 }} format={metres(2)} onCommit={(value) => setFacadeNumber(wall.wallId, wall.side, 'gap', value)} />
        </CardRow>
      ) : null}
    </>
  )
}

type SectionName = 'Layout' | 'Rules'

/** v57 (DECISIONS v37 Q3): one of the panel's two sections, of which one is open at a time. */
function Section({ name, note, open, onOpen, children }: { name: SectionName; note: string; open: boolean; onOpen: (name: SectionName | null) => void; children: ReactNode }) {
  return (
    <section className="pc-section">
      <h3>
        <button type="button" className="pc-section-head" aria-expanded={open} onClick={() => onOpen(open ? null : name)}>
          <span>{name}</span>
          <span className="pc-meta">{note}</span>
          <span className="pc-chevron" aria-hidden="true">
            ▾
          </span>
        </button>
      </h3>
      {/* Kept while closed: a rule half set up is there again. */}
      <div hidden={!open}>
        <div className="pc-body">{children}</div>
      </div>
    </section>
  )
}

const FITS: Record<FacadePattern['fit'], string> = { fixed: 'Fixed size', stretch: 'Stretch to fit', count: 'Count' }

/**
 * v38 (SPEC v38 rule 15): "Wrap round corners", off by default. On, the pattern runs on round every corner of the chain
 * from this face (rule 11); off, each face keeps it from its own start. Greyed where there is no corner to wrap round.
 */
function WrapSwitch({ wallId, side, faces }: { wallId: string; side: 'left' | 'right'; faces: number }) {
  const can = useHouse((s) => faces > 0 || wrapPlan(s.doc, wallId, side) !== null)
  const on = faces > 0
  return (
    <label className="pc-wrap" title={can ? undefined : 'This face meets no other wall end to end'}>
      <input type="checkbox" checked={on} disabled={!can} onChange={(event) => (event.target.checked ? wrapFace(wallId, side) : unwrapFace(wallId, side))} />
      Wrap round corners
      {can ? null : <span className="pc-meta">No corner</span>}
    </label>
  )
}

/**
 * A pattern layer's card (rule 11), on a wall's side or a screen. v38 (SPEC v38 rule 8): a curved wall's face works as a
 * straight one's; a face curving too tightly to carry a pattern says so.
 */
export function PatternCard({ host }: { host: PatternHost }) {
  const [section, setSection] = useState<SectionName | null>('Layout')
  const doc = useHouse((s) => s.doc)
  const pattern = hostLayer(doc, host)?.pattern
  const at = hostKey(host)
  // The face's handles show while this card is open.
  useEffect(() => {
    setCardFace(host)
    return () => setCardFace(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `at` is the host by value
  }, [at])
  // v38 (SPEC v38 rule 13): a wrapped face's pattern is the wrap's, laid out and counted over all its faces.
  const wrapped = host.kind === 'wall' ? wrapDrawOf(doc, host.wallId, host.side) : null
  const own = faceKey(hostFace(doc, host) ?? { length: 0, height: 0, openings: [] })
  const key = wrapped ? faceKey(wrapped.layout.face) : own
  const face = useMemo(() => JSON.parse(key) as PatternFace, [key])
  // A screen counts as it is drawn, segment by segment (a copy cut at a joint once); a wrap face by face.
  const windowsKey = JSON.stringify(wrapped ? null : hostWindows(doc, host))
  const ownCounts = useMemo(
    () => (pattern && !wrapped ? patternCounts(pattern, face, (JSON.parse(windowsKey) as ReturnType<typeof hostWindows>) ?? undefined) : null),
    [pattern, face, windowsKey, wrapped],
  )
  const counts = wrapped ? wrapped.layout.counts : ownCounts
  if (!pattern) return null
  const wall = host.kind === 'wall' ? doc.walls[host.wallId] : undefined
  const tight = Boolean(wall && arcOf(wall) && face.length <= 0)
  return (
    <div className="pattern-card">
      {tight ? <p className="pc-warn">This face curves too tightly to carry a pattern</p> : null}
      <Section name="Layout" note={FITS[pattern.fit]} open={section === 'Layout'} onOpen={setSection}>
        <PatternNumbers host={host} pattern={pattern} face={face} />
      </Section>
      <Section name="Rules" note={String(pattern.rules.length || 'None')} open={section === 'Rules'} onOpen={setSection}>
        <RuleStack host={host} pattern={pattern} face={face} />
      </Section>
      {host.kind === 'wall' ? <WrapSwitch wallId={host.wallId} side={host.side} faces={wrapped?.layout.faces.length ?? 0} /> : null}
      {counts && !tight ? (
        <div className="pc-counts" role="status">
          <span>{wrapped ? `${countsText(counts)} · ${wrapped.layout.faces.length} faces` : countsText(counts)}</span>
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
