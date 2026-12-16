// v36 (SPEC v36 rule 11): a pattern's rule stack in the card. Add (a property menu), remove, move up and down; each
// rule's property, driver and its numbers, min and max (none for omit) and ease. Every change is one undo step.
import { useEffect, useMemo, useRef, useState } from 'react'
import { FACADE_DRIVER_KINDS, FACADE_EASES, FACADE_PATTERN as L, FACADE_RULE_PROPERTIES } from '../../../core/constants'
import { imageBytes } from '../../../core/facadePattern'
import { useHouse } from '../../../core/store'
import type { FacadeDriver, FacadeDriverKind, FacadeEase, FacadePattern, FacadeRule, FacadeRuleProperty } from '../../../core/types'
import { useUI } from '../../../core/ui'
import {
  addRule,
  editPattern,
  isNoImage,
  moveRule,
  NO_IMAGE,
  nextSeed,
  removeRule,
  ruleIndexOf,
  withDriver,
  withDriverKind,
  withRule,
  type FaceSize,
  type PatternChange,
} from '../facadeEdit'
import { CardNumber } from './fields'
import { degrees, metres, plain } from './fieldSession'
import { imageFailureText, readImageFile, thumbnailUrl, type ImageDriver } from './imageDriver'
import { hostLayer, type PatternHost } from './patternHost'
import { stopPlacing, togglePlacing, useFacePlacing } from './placingStore'

const PROPERTY_LABELS: Record<FacadeRuleProperty, string> = {
  push: 'Push',
  turn: 'Turn',
  tilt: 'Tilt',
  size: 'Size',
  omit: 'Omit',
  shade: 'Shade',
  open: 'Open',
}
const DRIVER_LABELS: Record<FacadeDriverKind, string> = {
  constant: 'Constant',
  wave: 'Wave',
  point: 'Point',
  curve: 'Curve',
  noise: 'Noise',
  height: 'Height',
  openings: 'Openings',
  image: 'Image',
}
const EASE_LABELS: Record<FacadeEase, string> = { linear: 'Linear', in: 'Ease in', out: 'Ease out', inOut: 'Ease in and out', step: 'Step' }
/** Each ease drawn as its curve in a 16 × 16 box. */
const EASE_PATHS: Record<FacadeEase, string> = {
  linear: 'M2 14 L14 2',
  in: 'M2 14 Q10 14 14 2',
  out: 'M2 14 Q6 2 14 2',
  inOut: 'M2 14 C9 14 7 2 14 2',
  step: 'M2 14 H8 V2 H14',
}

/** How a property's min and max read and step. */
const PROPERTY_FORMAT: Record<Exclude<FacadeRuleProperty, 'omit'>, { step: number; format: (value: number) => string }> = {
  push: { step: 0.01, format: metres(2) },
  turn: { step: 1, format: degrees },
  tilt: { step: 1, format: degrees },
  size: { step: 0.05, format: (value) => `× ${value.toFixed(2)}` },
  shade: { step: 0.05, format: plain(2) },
  open: { step: 0.05, format: plain(2) },
}
const POSITION = { min: -100, max: 100, step: 0.01 }

/** One edit of the stack under its undo label; `reorders` when it moves or removes a rule. */
type Change = (label: string, fn: PatternChange, reorders?: boolean) => void
/** A picture read for the rule that was at `index` when it was chosen; it goes to that rule wherever it is by then. */
type PlaceImage = (rule: FacadeRule, index: number, driver: FacadeDriver) => void

interface StackProps {
  host: PatternHost
  pattern: FacadePattern
  face: FaceSize
}

/** A wave's phase as a slider. */
function Phase({ value, onCommit }: { value: number; onCommit: (value: number) => void }) {
  // The slider moves freely while held and commits once on release (the native change event), one undo per gesture.
  const [held, setHeld] = useState<number | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const latest = useRef(onCommit)
  useEffect(() => {
    latest.current = onCommit
  })
  useEffect(() => {
    const element = input.current
    if (!element) return
    const release = () => {
      latest.current(Number(element.value))
      setHeld(null)
    }
    element.addEventListener('change', release)
    return () => element.removeEventListener('change', release)
  }, [])
  const shown = held ?? value
  return (
    <div className="pc-number">
      <span className="pc-number-label">Phase</span>
      <input
        ref={input}
        className="pc-slider"
        type="range"
        min={0}
        max={0.99}
        step={0.01}
        aria-label="Phase"
        value={shown}
        onChange={(event) => setHeld(Number(event.target.value))}
      />
      <output className="pc-slider-value">{shown.toFixed(2)}</output>
    </div>
  )
}

function ImageChooser({ rule, index, driver, onDriver, placeImage }: { rule: FacadeRule; index: number; driver: ImageDriver; onDriver: (driver: FacadeDriver) => void; placeImage: PlaceImage }) {
  const input = useRef<HTMLInputElement>(null)
  const empty = isNoImage(driver)
  const thumbnail = useMemo(() => {
    const bytes = empty ? null : imageBytes(driver)
    return bytes ? thumbnailUrl(driver, bytes) : null
  }, [driver, empty])
  return (
    <div className="pc-image">
      <div className="pc-image-face" aria-hidden="true">
        {thumbnail ? <img src={thumbnail} alt="" /> : <span>{empty ? 'No image' : `${driver.width} × ${driver.height}`}</span>}
      </div>
      <div className="pc-image-actions">
        <button type="button" className="pc-small" onClick={() => input.current?.click()}>
          Choose image…
        </button>
        <button type="button" className="pc-small" disabled={empty} onClick={() => onDriver({ ...NO_IMAGE })}>
          Clear
        </button>
        {empty ? null : <span className="pc-meta">{`${driver.width} × ${driver.height} px`}</span>}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="visually-hidden"
        aria-label="Image file"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (!file) return
          readImageFile(file).then(
            (picked) => placeImage(rule, index, picked),
            (error: unknown) => useUI.getState().toast(imageFailureText(error, file.name)),
          )
        }}
      />
    </div>
  )
}

function DriverFields({ rule, index, onDriver, placeImage }: { rule: FacadeRule; index: number; onDriver: (driver: FacadeDriver) => void; placeImage: PlaceImage }) {
  const placing = useFacePlacing((s) => (s.placing?.ruleIndex === index ? s.placing.kind : null))
  const curveSoFar = useFacePlacing((s) => (s.placing?.ruleIndex === index ? s.curve.length : 0))
  const driver = rule.driver
  const num = (label: string, value: number, range: { min: number; max: number }, step: number, format: (v: number) => string, set: (v: number) => FacadeDriver) => (
    <CardNumber label={label} value={value} rule={{ ...range, step }} format={format} onCommit={(v) => onDriver(set(v))} />
  )
  switch (driver.kind) {
    case 'constant':
      return num('Value', driver.value, { min: 0, max: 1 }, 0.05, plain(2), (value) => ({ ...driver, value }))
    case 'wave':
      return (
        <>
          {num('Direction', driver.direction, { min: -180, max: 180 }, 5, degrees, (direction) => ({ ...driver, direction }))}
          {num('Length', driver.length, L.waveLength, 0.1, metres(1), (length) => ({ ...driver, length }))}
          <Phase value={driver.phase} onCommit={(phase) => onDriver({ ...driver, phase })} />
        </>
      )
    case 'point':
      return (
        <>
          {num('Across', driver.x, POSITION, POSITION.step, metres(2), (x) => ({ ...driver, x }))}
          {num('Up', driver.y, POSITION, POSITION.step, metres(2), (y) => ({ ...driver, y }))}
          {num('Radius', driver.radius, L.radius, 0.05, metres(2), (radius) => ({ ...driver, radius }))}
          <button type="button" className="pc-small pc-wide" aria-pressed={placing === 'point'} onClick={() => startPlacing(index, 'point')}>
            {placing === 'point' ? 'Click the face… (Esc stops)' : 'Place on face'}
          </button>
        </>
      )
    case 'curve':
      return (
        <>
          {num('Radius', driver.radius, L.radius, 0.05, metres(2), (radius) => ({ ...driver, radius }))}
          <button type="button" className="pc-small pc-wide" aria-pressed={placing === 'curve'} onClick={() => startPlacing(index, 'curve')}>
            {placing === 'curve' ? `Click points… ${curveSoFar} (Enter ends)` : 'Draw on face'}
          </button>
          <span className="pc-meta">{`${driver.points.length} points`}</span>
        </>
      )
    case 'noise':
      return (
        <>
          {num('Scale', driver.scale, L.noiseScale, 0.05, metres(2), (scale) => ({ ...driver, scale }))}
          {num('Seed', driver.seed, L.seed, 1, (v) => String(v), (seed) => ({ ...driver, seed }))}
          <button type="button" className="pc-small pc-wide" onClick={() => onDriver({ ...driver, seed: nextSeed(driver.seed) })}>
            New seed
          </button>
        </>
      )
    case 'height':
      return <span className="pc-meta">0 at the bottom, 1 at the top</span>
    case 'openings':
      return num('Radius', driver.radius, L.radius, 0.05, metres(2), (radius) => ({ ...driver, radius }))
    case 'image':
      return <ImageChooser rule={rule} index={index} driver={driver} onDriver={onDriver} placeImage={placeImage} />
  }
}

/** Starts placing on the face, the button that started it let go so Enter and Esc reach the drawing. */
function startPlacing(ruleIndex: number, kind: 'point' | 'curve') {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  togglePlacing({ ruleIndex, kind })
}

function RuleCard({ rule, index, count, face, change, placeImage }: { rule: FacadeRule; index: number; count: number; face: FaceSize; change: Change; placeImage: PlaceImage }) {
  const range = L.rule[rule.property]
  const look = rule.property === 'omit' ? null : PROPERTY_FORMAT[rule.property]
  return (
    <li className="pc-rule">
      <div className="pc-rule-head">
        <select
          aria-label={`Rule ${index + 1} property`}
          value={rule.property}
          onChange={(event) => change('Facade rule property', withRule(index, { property: event.target.value as FacadeRuleProperty }))}
        >
          {FACADE_RULE_PROPERTIES.map((property) => (
            <option key={property} value={property}>
              {PROPERTY_LABELS[property]}
            </option>
          ))}
        </select>
        <span className="pc-by">by</span>
        <select
          aria-label={`Rule ${index + 1} driver`}
          value={rule.driver.kind}
          onChange={(event) => change('Facade rule driver', withDriverKind(index, event.target.value as FacadeDriverKind, face))}
        >
          {FACADE_DRIVER_KINDS.map((kind) => (
            <option key={kind} value={kind}>
              {DRIVER_LABELS[kind]}
            </option>
          ))}
        </select>
        <span className="pc-rule-tools">
          <button type="button" className="pc-icon" aria-label={`Move rule ${index + 1} up`} disabled={index === 0} onClick={() => change('Move facade rule', moveRule(index, -1), true)}>
            ↑
          </button>
          <button type="button" className="pc-icon" aria-label={`Move rule ${index + 1} down`} disabled={index === count - 1} onClick={() => change('Move facade rule', moveRule(index, 1), true)}>
            ↓
          </button>
          <button type="button" className="pc-icon" aria-label={`Remove rule ${index + 1}`} onClick={() => change('Remove facade rule', removeRule(index), true)}>
            ×
          </button>
        </span>
      </div>
      <DriverFields rule={rule} index={index} onDriver={(driver) => change('Facade rule driver', withDriver(index, driver))} placeImage={placeImage} />
      {look ? (
        <>
          <CardNumber label="Min" value={rule.min} rule={{ ...range, step: look.step }} format={look.format} onCommit={(min) => change('Facade rule min', withRule(index, { min }))} />
          <CardNumber label="Max" value={rule.max} rule={{ ...range, step: look.step }} format={look.format} onCommit={(max) => change('Facade rule max', withRule(index, { max }))} />
        </>
      ) : null}
      <div className="pc-ease" role="group" aria-label={`Rule ${index + 1} ease`}>
        {FACADE_EASES.map((ease) => (
          <button key={ease} type="button" aria-pressed={rule.ease === ease} aria-label={EASE_LABELS[ease]} title={EASE_LABELS[ease]} onClick={() => change('Facade rule ease', withRule(index, { ease }))}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              <path d={EASE_PATHS[ease]} />
            </svg>
          </button>
        ))}
      </div>
    </li>
  )
}

export function RuleStack({ host, pattern, face }: StackProps) {
  const [adding, setAdding] = useState(false)
  const change: Change = (label, fn, reorders = false) => {
    // A point or curve being placed names its rule by its place in the stack, which a move or a removal changes.
    if (reorders) stopPlacing()
    editPattern(host, label, fn)
  }
  const placeImage: PlaceImage = (rule, index, driver) => {
    const rules = hostLayer(useHouse.getState().doc, host)?.pattern?.rules ?? []
    const at = ruleIndexOf(rules, rule, index)
    if (at < 0) return useUI.getState().toast('The rule changed while the picture was read; choose it again')
    editPattern(host, 'Facade rule driver', withDriver(at, driver))
  }
  return (
    <div className="pc-rules">
      <div className="pc-rules-head">
        <span className="pc-row-label">Rules</span>
        <button type="button" className="pc-small" aria-expanded={adding} onClick={() => setAdding(!adding)}>
          Add rule <span className="pc-chevron" aria-hidden="true">▾</span>
        </button>
      </div>
      {adding ? (
        <div className="pc-menu" role="menu" aria-label="Rule property">
          {FACADE_RULE_PROPERTIES.map((property) => (
            <button
              key={property}
              type="button"
              role="menuitem"
              onClick={() => {
                setAdding(false)
                change('Add facade rule', addRule(property, face))
              }}
            >
              {PROPERTY_LABELS[property]}
            </button>
          ))}
        </div>
      ) : null}
      {pattern.rules.length ? (
        <ol className="pc-rule-list">
          {pattern.rules.map((rule, index) => (
            <RuleCard key={index} rule={rule} index={index} count={pattern.rules.length} face={face} change={change} placeImage={placeImage} />
          ))}
        </ol>
      ) : (
        <p className="pc-meta">No rules: every copy is the same.</p>
      )}
    </div>
  )
}
