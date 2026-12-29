// The Glass group on a selected opening's card (fill glass) and a selected glass railing's card (SPEC v21 rules U1, U2):
// pattern, size, tint and frost. One change is one commit, made by the caller.
import { GLASS_PATTERNS, GLASS_TINTS } from '../../core/constants'
import { patched } from '../../core/editEach'
import type { Glass, GlassPattern, GlassTint } from '../../core/types'
import { NumberField, OptionButton, OptionGroup } from '../../hud/controls'
import { MIXED } from '../bar/mixed'
import { metresOf, rectangularOf, squareOf } from './blockChoice'
import { GLASS_TINT_COLOR } from './tints'

const PATTERN_LABELS: Record<GlassPattern, string> = { none: 'None', ribs: 'Ribs', blocks: 'Blocks', hammered: 'Hammered' }
const TINT_LABELS: Record<GlassTint, string> = { clear: 'Clear', grey: 'Grey', bronze: 'Bronze', green: 'Green', blue: 'Blue' }
/** The size reads in centimetres, which is what a person judges a rib or a block by; the glass keeps metres. */
const SIZE_CM = { min: 0.5, max: 40, step: 0.5 }
const FROST = { min: 0, max: 1, step: 0.05 }
/** v24 (SPEC v24 G2): a rectangular block's sides and joint, in millimetres (the card's reading; the glass keeps metres) */
const BLOCK_SIDE_MM = { min: 20, max: 400, step: 1 }
const JOINT_MM = { min: 0, max: 20, step: 1 }
const centimetres = (metres: number) => Math.round(metres * 1000) / 10
const millimetres = (metres: number) => Math.round(metres * 1000)

/** What several can differ in; `block` is square or rectangular, and its sizes each count by themselves. */
export type GlassField = keyof Glass | keyof NonNullable<Glass['block']>

interface GlassControlsProps {
  glass: Glass
  /** the whole glass as asked for, and what was pressed as a change to any glass; the caller makes the one commit */
  onChange: (glass: Glass, to: (own: Glass) => Glass) => void
  /** v57 (SPEC v57 rule 25): the fields in which several differ, of which `glass` is one's */
  mixed?: ReadonlySet<GlassField>
}

export function GlassControls({ glass, onChange, mixed }: GlassControlsProps) {
  const each = (to: (own: Glass) => Glass) => onChange(to(glass), to)
  const change = (patch: Partial<Glass>) => each((own) => patched(own, patch))
  /** One size of a rectangular block; a square one has none, and stays. */
  const size = (patch: Partial<NonNullable<Glass['block']>>) => each((own) => (own.pattern === 'blocks' && own.block ? { ...own, block: { ...own.block, ...patch } } : own))
  const differs = (field: GlassField) => mixed?.has(field) === true
  // The block grid (v24) is read only with the Blocks pattern; the card shows its fields only then.
  const block = glass.pattern === 'blocks' ? glass.block : undefined
  return (
    <>
      <OptionGroup label="Pattern">
        {GLASS_PATTERNS.map((pattern) => (
          <OptionButton key={pattern} selected={!differs('pattern') && glass.pattern === pattern} onClick={() => change({ pattern })}>
            {PATTERN_LABELS[pattern]}
          </OptionButton>
        ))}
        {differs('pattern') ? <span>{MIXED}</span> : null}
      </OptionGroup>
      {glass.pattern !== 'none' && !block ? (
        <OptionGroup label="Size">
          <NumberField
            label="Size"
            value={centimetres(glass.size)}
            rule={SIZE_CM}
            format={(cm) => `${cm} cm`}
            mixed={differs('size')}
            onCommit={(cm) => change({ size: Number((cm / 100).toFixed(6)) })}
          />
        </OptionGroup>
      ) : null}
      {glass.pattern === 'blocks' ? (
        <OptionGroup label="Block">
          <OptionButton selected={!differs('block') && !block} onClick={() => each(squareOf)}>
            Square
          </OptionButton>
          <OptionButton selected={!differs('block') && !!block} onClick={() => each((own) => (own.block ? own : rectangularOf(own)))}>
            Rectangular
          </OptionButton>
          {differs('block') ? <span>{MIXED}</span> : null}
        </OptionGroup>
      ) : null}
      {block ? (
        <>
          <OptionGroup label="Width">
            <NumberField
              label="Width"
              value={millimetres(block.w)}
              rule={BLOCK_SIDE_MM}
              format={(mm) => `${mm} mm`}
              mixed={differs('w')}
              onCommit={(mm) => size({ w: metresOf(mm) })}
            />
          </OptionGroup>
          <OptionGroup label="Height">
            <NumberField
              label="Height"
              value={millimetres(block.h)}
              rule={BLOCK_SIDE_MM}
              format={(mm) => `${mm} mm`}
              mixed={differs('h')}
              onCommit={(mm) => size({ h: metresOf(mm) })}
            />
          </OptionGroup>
          <OptionGroup label="Joint">
            <NumberField
              label="Joint"
              value={millimetres(block.joint)}
              rule={JOINT_MM}
              format={(mm) => `${mm} mm`}
              mixed={differs('joint')}
              onCommit={(mm) => size({ joint: metresOf(mm) })}
            />
          </OptionGroup>
        </>
      ) : null}
      <OptionGroup label="Tint">
        {GLASS_TINTS.map((tint) => (
          <OptionButton key={tint} selected={!differs('tint') && glass.tint === tint} swatch={GLASS_TINT_COLOR[tint]} onClick={() => change({ tint })}>
            {TINT_LABELS[tint]}
          </OptionButton>
        ))}
        {differs('tint') ? <span>{MIXED}</span> : null}
      </OptionGroup>
      <OptionGroup label="Frosted">
        <NumberField
          label="Frosted"
          value={glass.roughness}
          rule={FROST}
          format={(value) => value.toFixed(2)}
          mixed={differs('roughness')}
          onCommit={(roughness) => change({ roughness })}
        />
      </OptionGroup>
    </>
  )
}
