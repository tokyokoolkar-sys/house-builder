// The Glass group on a selected opening's card (fill glass) and a selected glass railing's card (SPEC v21 rules U1, U2):
// pattern, size, tint and frost. One change is one commit, made by the caller.
import { GLASS_PATTERNS, GLASS_TINTS } from '../../core/constants'
import type { Glass, GlassPattern, GlassTint } from '../../core/types'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { GLASS_TINT_COLOR } from './tints'

const PATTERN_LABELS: Record<GlassPattern, string> = { none: 'None', ribs: 'Ribs', blocks: 'Blocks', hammered: 'Hammered' }
const TINT_LABELS: Record<GlassTint, string> = { clear: 'Clear', grey: 'Grey', bronze: 'Bronze', green: 'Green', blue: 'Blue' }
/** The size reads in centimetres, which is what a person judges a rib or a block by; the glass keeps metres. */
const SIZE_CM = { min: 0.5, max: 40, step: 0.5 }
const FROST = { min: 0, max: 1, step: 0.05 }

const centimetres = (metres: number) => Math.round(metres * 1000) / 10

interface GlassControlsProps {
  glass: Glass
  /** the whole glass as asked for; the caller makes the one commit */
  onChange: (glass: Glass) => void
}

export function GlassControls({ glass, onChange }: GlassControlsProps) {
  return (
    <>
      <OptionGroup label="Pattern">
        {GLASS_PATTERNS.map((pattern) => (
          <OptionButton key={pattern} selected={glass.pattern === pattern} onClick={() => onChange({ ...glass, pattern })}>
            {PATTERN_LABELS[pattern]}
          </OptionButton>
        ))}
      </OptionGroup>
      {glass.pattern !== 'none' ? (
        <OptionGroup label="Size">
          <NumberField
            label="Size"
            value={centimetres(glass.size)}
            rule={SIZE_CM}
            format={(cm) => `${cm} cm`}
            onCommit={(cm) => onChange({ ...glass, size: Number((cm / 100).toFixed(6)) })}
          />
        </OptionGroup>
      ) : null}
      <OptionGroup label="Tint">
        {GLASS_TINTS.map((tint) => (
          <OptionButton key={tint} selected={glass.tint === tint} swatch={GLASS_TINT_COLOR[tint]} onClick={() => onChange({ ...glass, tint })}>
            {TINT_LABELS[tint]}
          </OptionButton>
        ))}
      </OptionGroup>
      <OptionGroup label="Frosted">
        <NumberField
          label="Frosted"
          value={glass.roughness}
          rule={FROST}
          format={(value) => value.toFixed(2)}
          onCommit={(roughness) => onChange({ ...glass, roughness })}
        />
      </OptionGroup>
    </>
  )
}
