// v36 (SPEC v36 rule 10): the facade picker's presets. Each pattern preset is a whole new layer, its pattern named
// after it; sizes from RESEARCH-FACADE.md as the track C brief gives them. The four old kinds are listed here too and
// make today's layers (facadeEdit's setFacadeKind). Pure: no React, no store.
import { FACADE, FACADE_PATTERN } from '../../../core/constants'
import { DEFAULT_FINISH } from '../../../core/finishes'
import type { CellPart, CellPartKind, Facade, FacadeKind, FacadeMaterial, FacadePattern } from '../../../core/types'

/** The materials the presets use, each with its colour. */
export const PRESET_MATERIALS = {
  brick: { kind: 'brick', color: '#b5603c' },
  terracotta: { kind: 'terracotta', color: '#c46a3c' },
  corten: { kind: 'corten', color: '#8a4a2a' },
  aluminium: { kind: 'aluminium', color: '#b9bec4' },
  timber: { kind: 'timber', color: '#9a6b43' },
  glass: { kind: 'glass', color: '#dfe9ef' },
} as const satisfies Record<string, FacadeMaterial>

type Placing = Partial<Pick<CellPart, 'x' | 'y' | 'z' | 'pitch' | 'yaw' | 'roll' | 'holes'>>

/** One part of sx × sy × sz, centred on the cell unless placed. */
function part(kind: CellPartKind, [sx, sy, sz]: [number, number, number], material: FacadeMaterial, at: Placing = {}): CellPart {
  return { kind, x: 0, y: 0, z: 0, sx, sy, sz, pitch: 0, yaw: 0, roll: 0, ...at, material: { ...material } }
}

/** A pattern of one cell: stretched to fit, no joints, offsets or rules, unless told otherwise. */
function pattern([w, h, d]: [number, number, number], parts: CellPart[], layout: Partial<Omit<FacadePattern, 'cell'>> = {}): FacadePattern {
  return {
    cell: { w, h, d, parts },
    fit: 'stretch',
    countX: FACADE_PATTERN.count.default,
    countY: FACADE_PATTERN.count.default,
    jointX: 0,
    jointY: 0,
    rowOffset: 0,
    colOffset: 0,
    offsetX: 0,
    offsetY: 0,
    atOpenings: 'skip',
    rules: [],
    ...layout,
  }
}

/** A pattern layer standing `gap` from the face; the old kinds' numbers keep their defaults, unused. */
function layer(name: string, gap: number, made: FacadePattern): Facade {
  return {
    kind: 'pattern',
    gap,
    depth: FACADE.depth.default,
    size: FACADE.size.default,
    spacing: FACADE.spacing.default,
    finish: DEFAULT_FINISH.frame('classic'),
    pattern: { ...made, preset: name },
  }
}

const M = PRESET_MATERIALS
/** a brick: 215 × 65 × 100 mm */
const BRICK: [number, number, number] = [0.215, 0.065, 0.1]
/**
 * A perforated or mesh sheet's thickness: the least part size (SPEC v36 rule 3), where the brief's 3 and 4 mm would be
 * pulled in by the limits, so a preset stays exactly as picked.
 */
const SHEET = FACADE_PATTERN.partSize.min
/** the face's wave both Wave rules follow */
const WAVE = { kind: 'wave', direction: 25, length: 6, phase: 0 } as const

export type PresetGroup = 'Simple' | 'Brick' | 'Shade' | 'Relief'
export const PRESET_GROUPS: readonly PresetGroup[] = ['Simple', 'Brick', 'Shade', 'Relief']

type OldKind = Exclude<FacadeKind, 'pattern'>
/** A picker entry: one of today's kinds, or a pattern made new each time it is picked. */
export type Preset = { name: string; group: PresetGroup; old: OldKind } | { name: string; group: PresetGroup; make: () => Facade }

const made = (name: string, group: PresetGroup, make: (name: string) => Facade): Preset => ({ name, group, make: () => make(name) })

export const PRESETS: readonly Preset[] = [
  { name: 'Louvres ↕', group: 'Simple', old: 'louvreV' },
  { name: 'Louvres ↔', group: 'Simple', old: 'louvreH' },
  { name: 'Screen', group: 'Simple', old: 'screen' },
  { name: 'Boards', group: 'Simple', old: 'boards' },
  made('Sawtooth', 'Brick', (name) => layer(name, 0, pattern([0.16, 0.075, 0.12], [part('box', BRICK, M.brick, { z: 0.04, yaw: 45 })], { rowOffset: 0.5 }))),
  made('Wave', 'Brick', (name) =>
    layer(
      name,
      0,
      pattern([0.225, 0.075, 0.1], [part('box', BRICK, M.brick, { z: 0.05 })], {
        rowOffset: 0.5,
        rules: [
          // v36 merge: half the cell's depth, the most rule 12 calls buildable, so the preset raises no hint of its own.
          { property: 'push', driver: { ...WAVE }, min: 0, max: 0.05, ease: 'inOut' },
          { property: 'turn', driver: { ...WAVE }, min: 0, max: 20, ease: 'inOut' },
        ],
      }),
    ),
  ),
  made('Hit-and-miss', 'Brick', (name) => layer(name, 0, pattern([0.45, 0.075, 0.1], [part('box', BRICK, M.brick, { x: -0.1125, z: 0.05 })], { rowOffset: 0.5 }))),
  made('Stack', 'Brick', (name) => layer(name, 0, pattern([0.225, 0.075, 0.1], [part('box', BRICK, M.brick, { z: 0.05 })]))),
  // A blade every 0.3 m, the face's full height: a 3 m cell stretched to fit.
  made('Fins', 'Shade', (name) => layer(name, 0.05, pattern([0.3, 3, 0.3], [part('box', [0.05, 3, 0.3], M.aluminium, { z: 0.15 })]))),
  made('Slats', 'Shade', (name) => layer(name, 0.3, pattern([0.075, 3, 0.05], [part('box', [0.045, 3, 0.045], M.timber, { z: 0.025 })]))),
  made('Terracotta rods', 'Shade', (name) => layer(name, 0.3, pattern([1.5, 0.12, 0.06], [part('box', [1.5, 0.05, 0.05], M.terracotta, { z: 0.03 })]))),
  made('Perforated', 'Shade', (name) =>
    layer(name, 0.3, pattern([1.2, 2.4, 0.01], [part('panel', [1.19, 2.39, SHEET], M.aluminium, { z: 0.005, holes: { shape: 'round', pitch: 0.02, open: 0.3 } })])),
  ),
  made('Mesh', 'Shade', (name) => layer(name, 0.3, pattern([1, 3, 0.01], [part('mesh', [0.99, 2.99, SHEET], M.aluminium, { z: 0.005 })]))),
  made('Diamond tiles', 'Relief', (name) => layer(name, 0, pattern([0.3, 0.3, 0.15], [part('box', [0.21, 0.21, 0.21], M.terracotta, { roll: 45 })], { rowOffset: 0.5 }))),
  made('Sawtooth tiles', 'Relief', (name) => layer(name, 0, pattern([0.3, 0.3, 0.1], [part('wedge', [0.3, 0.3, 0.1], M.terracotta, { z: 0.05 })]))),
  made('Glass blocks', 'Relief', (name) => layer(name, 0, pattern([0.2, 0.2, 0.08], [part('box', [0.19, 0.19, 0.08], M.glass, { z: 0.04 })], { atOpenings: 'skip' }))),
]

/** The entry of this name, if there is one. */
export const presetNamed = (name: string): Preset | undefined => PRESETS.find((preset) => preset.name === name)

/** The entry a layer was picked as: its old kind, or its pattern's preset; undefined for none or an unnamed pattern. */
export function presetOf(facade: Facade | undefined): Preset | undefined {
  if (!facade) return undefined
  if (facade.kind !== 'pattern') return PRESETS.find((preset) => 'old' in preset && preset.old === facade.kind)
  const name = facade.pattern?.preset
  return name === undefined ? undefined : PRESETS.find((preset) => 'make' in preset && preset.name === name)
}

/** Whether a layer is a shade preset (rule 12's orientation hints): the Shade group, or louvres. */
export const isShadePreset = (facade: Facade): boolean => {
  const preset = presetOf(facade)
  return preset?.group === 'Shade' || facade.kind === 'louvreV' || facade.kind === 'louvreH'
}
