// The controls shared by the opening tool's card and a selected opening's card:
// preset, fill, size and, for glass, style and panes.
import type { ReactNode } from 'react'
import {
  OPENING_FILLS,
  OPENING_MIN_SIZE,
  OPENING_PRESETS_LIST,
  PANES_ACROSS_MAX,
  PANES_DOWN_MAX,
  WINDOW_STYLES,
} from '../../core/constants'
import { ARCH_RISE_MIN, OPENING_SHAPES, ROUND_MAX, ROUND_MIN } from '../../core/constants'
import { archRise, openingShape } from '../../core/openingShape'
import type { OpeningFill, OpeningPreset, OpeningShape, OpeningSpec, WindowStyle } from '../../core/types'
import { useUI } from '../../core/ui'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { FILL_LABELS, OPENING_LABELS } from './placement'
import { METRE_STEPS } from '../../scene/arrowMath'
import { cardPatch, diameterPatch, presetOf, rounded, stepped } from './spec'
import { paneLimits } from './panesShown'
import './openings.css'

const icon = (children: ReactNode) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
)

const ICONS: Record<OpeningPreset, ReactNode> = {
  door: icon(<path d="M5 21V4h14v17M3 21h18M15 12.5v1" />),
  doubleDoor: icon(<path d="M3 21V4h18v17M12 4v17M3 21h18M10.5 12.5v1M13.5 12.5v1" />),
  windowSmall: icon(<path d="M5 7h14v10H5zM5 12h14M12 7v10" />),
  windowTall: icon(<path d="M7 3h10v18H7zM7 12h10" />),
  glassWall: icon(<path d="M3 5h18v14H3zM9 5v14M15 5v14" />),
}

const SHORT_FILLS: Record<OpeningFill, string> = { ...FILL_LABELS, glass: 'Glass' }
const STYLE_LABELS: Record<WindowStyle, string> = { classic: 'Classic', modern: 'Modern' }
/** The field's range; the opening rules (wall top, wall length, doors) refuse what does not fit, with a toast. */
const SIZES = [
  { key: 'width', label: 'Width', min: OPENING_MIN_SIZE, max: 10 },
  { key: 'height', label: 'Height', min: OPENING_MIN_SIZE, max: 6 },
  { key: 'sill', label: 'Sill', min: 0, max: 6 },
] as const

const SHAPE_LABELS: Record<OpeningShape, string> = { rect: 'Rect', arch: 'Arch', round: 'Round' }
/** v16: one press of the rise stepper (SPEC v16 rule 5) */
const RISE_STEP = 0.05

const metres = (value: number) => `${Number(value.toFixed(2))} m`

const upTo = (max: number) => Array.from({ length: max }, (_, i) => i + 1)

interface SpecControlsProps {
  spec: OpeningSpec
  onPreset: (preset: OpeningPreset) => void
  /** the whole spec as asked for; the caller decides whether the rules accept it */
  onChange: (spec: OpeningSpec) => void
}

/** The title of a pane button the window is too narrow or short for (SPEC v21 rule P1). */
const TOO_NARROW = 'Too narrow for more panes'

export function SpecControls({ spec, onPreset, onChange }: SpecControlsProps) {
  const preset = presetOf(spec)
  const shape = openingShape(spec)
  const limits = paneLimits(spec)
  const change = (patch: Partial<OpeningSpec>) => {
    // v16: a door fill turns a round opening into a rectangle in the same edit, and says so (SPEC v16 rule 5).
    const asked = cardPatch(spec, patch)
    if (asked.toast) useUI.getState().toast(asked.toast)
    if (asked.spec !== spec) onChange(asked.spec)
  }
  const reshape = (next: OpeningShape) => {
    if (next !== shape) change({ shape: next })
  }
  // A round opening's width and height are one diameter.
  const sizes = shape === 'round' ? SIZES.filter(({ key }) => key === 'sill') : SIZES
  return (
    <div className="opening-spec">
      <OptionGroup label="Preset">
        <div className="opening-four">
          {OPENING_PRESETS_LIST.map((option) => (
            <button
              key={option}
              type="button"
              className="option-button opening-kind"
              aria-pressed={option === preset}
              onClick={() => onPreset(option)}
            >
              {ICONS[option]}
              <span>{OPENING_LABELS[option]}</span>
            </button>
          ))}
        </div>
      </OptionGroup>
      <OptionGroup label="Fill">
        <div className="opening-four">
          {OPENING_FILLS.map((fill) => (
            <OptionButton key={fill} selected={spec.fill === fill} onClick={() => change({ fill })}>
              {SHORT_FILLS[fill]}
            </OptionButton>
          ))}
        </div>
      </OptionGroup>
      <OptionGroup label="Shape">
        {OPENING_SHAPES.map((option) => (
          <OptionButton key={option} selected={shape === option} onClick={() => reshape(option)}>
            {SHAPE_LABELS[option]}
          </OptionButton>
        ))}
      </OptionGroup>
      {shape === 'round' ? (
        <OptionGroup label="Diameter">
          <NumberField
            label="Diameter"
            value={spec.width}
            rule={{ min: ROUND_MIN, max: ROUND_MAX, step: METRE_STEPS.step }}
            format={metres}
            onCommit={(value) => change(diameterPatch(value))}
            onStep={(direction) => change(diameterPatch(stepped(spec.width, direction)))}
          />
        </OptionGroup>
      ) : null}
      {sizes.map(({ key, label, min, max }) => (
        <OptionGroup key={key} label={label}>
          <NumberField
            label={label}
            value={spec[key]}
            rule={{ min, max, step: METRE_STEPS.step }}
            format={metres}
            onCommit={(value) => change({ [key]: value })}
            // A tenth a press, from wherever an arrow left it.
            onStep={(direction) => change({ [key]: stepped(spec[key], direction) })}
          />
        </OptionGroup>
      ))}
      {shape === 'arch' ? (
        <OptionGroup label="Rise">
          <NumberField
            label="Rise"
            value={archRise(spec)}
            rule={{ min: ARCH_RISE_MIN, max: Math.min(spec.width / 2, spec.height), step: RISE_STEP }}
            format={metres}
            onCommit={(value) => change({ rise: value })}
            onStep={(direction) => change({ rise: rounded(archRise(spec) + direction * RISE_STEP) })}
          />
        </OptionGroup>
      ) : null}
      {spec.fill === 'glass' ? (
        <>
          <OptionGroup label="Style">
            {WINDOW_STYLES.map((style) => (
              <OptionButton key={style} selected={spec.style === style} onClick={() => change({ style })}>
                {STYLE_LABELS[style]}
              </OptionButton>
            ))}
          </OptionGroup>
          <OptionGroup label="Panes across">
            <div className="opening-four">
              {upTo(PANES_ACROSS_MAX).map((across) => (
                <OptionButton
                  key={across}
                  selected={spec.panes.across === across}
                  disabled={across > limits.across}
                  title={across > limits.across ? TOO_NARROW : undefined}
                  onClick={() => change({ panes: { ...spec.panes, across } })}
                >
                  {across}
                </OptionButton>
              ))}
            </div>
          </OptionGroup>
          <OptionGroup label="Panes down">
            <div className="opening-four">
              {upTo(PANES_DOWN_MAX).map((down) => (
                <OptionButton
                  key={down}
                  selected={spec.panes.down === down}
                  disabled={down > limits.down}
                  title={down > limits.down ? TOO_NARROW : undefined}
                  onClick={() => change({ panes: { ...spec.panes, down } })}
                >
                  {down}
                </OptionButton>
              ))}
            </div>
          </OptionGroup>
        </>
      ) : null}
    </div>
  )
}
