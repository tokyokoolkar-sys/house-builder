import { Color, Mesh, MeshPhysicalMaterial, MeshStandardMaterial } from 'three'
import { describe, expect, it } from 'vitest'
import { DEFAULT_GLASS } from '../../core/constants'
import { useLookStore } from '../../core/look'
import type { Glass, GlassUnit } from '../../core/types'
import { useUI } from '../../core/ui'
import { glassCacheSize, glassInfo, glassMaterial, isClearGlass, paneKind, siteGlass } from './glassMaterial'
import { glassUnitData, GLASS_UNIT, onePaneUnit, PANE_PASS, PANE_TRACED } from '../../scene/gi/glass/unitData'
import { glassOfItem } from './glassModel'
import { blockTexture, PATTERN_STRENGTH, PATTERN_THICKNESS, patternTexture } from './patterns'
import { GLASS_TINT_COLOR, GLASS_TINT_OPACITY } from './tints'

const glass = (patch: Partial<Glass> = {}): Glass => ({ ...DEFAULT_GLASS, ...patch })
const hex = (color: string) => new Color(color).getHex()

describe('glassMaterial (SPEC v21 rules R2-R4)', () => {
  it('is one shared object per glass value', () => {
    const a = glassMaterial(glass({ pattern: 'ribs', size: 0.02, tint: 'grey' }))
    expect(glassMaterial({ pattern: 'ribs', size: 0.02, tint: 'grey', roughness: 0 })).toBe(a)
    expect(glassMaterial(glass({ pattern: 'ribs', size: 0.03, tint: 'grey' }))).not.toBe(a)
    expect(glassMaterial(glass({ pattern: 'ribs', size: 0.02, tint: 'blue' }))).not.toBe(a)
    expect(glassMaterial(glass({ pattern: 'blocks', size: 0.02, tint: 'grey' }))).not.toBe(a)
    expect(glassMaterial(glass({ pattern: 'ribs', size: 0.02, tint: 'grey', roughness: 0.5 }))).not.toBe(a)
  })

  it('takes the clear path without a pattern up to roughness 0.3, else the transmissive one', () => {
    expect(isClearGlass(glass({ roughness: 0.3 }))).toBe(true)
    expect(isClearGlass(glass({ roughness: 0.31 }))).toBe(false)
    for (const pattern of ['ribs', 'blocks', 'hammered'] as const) expect(isClearGlass(glass({ pattern }))).toBe(false)
    expect(glassMaterial(glass({ roughness: 0.3 })).transmission).toBe(0)
    expect(glassMaterial(glass({ roughness: 0.31 })).transmission).toBe(1)
    expect(glassMaterial(glass({ pattern: 'hammered' })).transmission).toBe(1)
  })

  it.each(['clear', 'grey', 'bronze', 'green', 'blue'] as const)('clear %s glass: its tint, its opacity, blended, no depth', (tint) => {
    const m = glassMaterial(glass({ tint, roughness: 0.1 }))
    expect(m).toBeInstanceOf(MeshPhysicalMaterial)
    expect(m.color.getHex()).toBe(hex(GLASS_TINT_COLOR[tint]))
    expect(m.opacity).toBe(GLASS_TINT_OPACITY[tint])
    expect(m).toMatchObject({ transparent: true, depthWrite: false, transmission: 0, metalness: 0, ior: 1.5, roughness: 0.1 })
    expect(m.normalMap).toBeNull()
  })

  it('roughness is never below 0.05', () => {
    expect(glassMaterial(glass()).roughness).toBe(0.05)
  })

  it.each(['ribs', 'blocks', 'hammered'] as const)('%s glass: transmissive, its thickness and strength, its map repeating every size', (pattern) => {
    const m = glassMaterial(glass({ pattern, size: 0.04, tint: 'bronze', roughness: 0.2 }))
    expect(m.color.getHex()).toBe(hex(GLASS_TINT_COLOR.bronze))
    expect(m).toMatchObject({ transmission: 1, transparent: false, thickness: PATTERN_THICKNESS[pattern], ior: 1.5, metalness: 0, roughness: 0.2 })
    expect(m.normalScale.x).toBe(PATTERN_STRENGTH[pattern])
    expect(m.normalScale.y).toBe(PATTERN_STRENGTH[pattern])
    const map = m.normalMap!
    expect(map.repeat.x).toBeCloseTo(1 / 0.04, 9)
    expect(map.repeat.y).toBeCloseTo(1 / 0.04, 9)
    // A clone of the pattern's own texture: the image is shared.
    expect(map.source).toBe(patternTexture(pattern).source)
  })

  it('frosted glass without a pattern is transmissive with no map, at the thinnest thickness', () => {
    const m = glassMaterial(glass({ roughness: 0.6, tint: 'green' }))
    expect(m).toMatchObject({ transmission: 1, thickness: PATTERN_THICKNESS.none, roughness: 0.6 })
    expect(m.color.getHex()).toBe(hex(GLASS_TINT_COLOR.green))
    expect(m.normalMap).toBeNull()
  })

  it('an opening or railing without glass has the default glass', () => {
    expect(glassOfItem({})).toBe(DEFAULT_GLASS)
    const own = glass({ tint: 'blue' })
    expect(glassOfItem({ glass: own })).toBe(own)
  })

  it('a site keeps its Classic material in Classic, or with draw options of its own', () => {
    const classic = new MeshStandardMaterial()
    expect(siteGlass(classic, DEFAULT_GLASS, 'classic')).toBe(classic)
    expect(siteGlass(classic, DEFAULT_GLASS, 'new', false)).toBe(classic)
    expect(siteGlass(classic, DEFAULT_GLASS, 'new')).toBe(glassMaterial(DEFAULT_GLASS))
  })
})

describe('nothing grows (SPEC v21 rule R7)', () => {
  it('switching the look ten times and editing glass back and forth adds nothing past one per glass value', () => {
    const values: Glass[] = [
      glass({ pattern: 'ribs', size: 0.021, tint: 'clear' }),
      glass({ pattern: 'blocks', size: 0.19, tint: 'clear' }),
      glass({ pattern: 'hammered', size: 0.05, tint: 'green', roughness: 0.15 }),
      glass({ roughness: 0.65, tint: 'grey' }),
      glass({ roughness: 0.2, tint: 'bronze' }),
    ]
    const drawn = (look: 'classic' | 'new', g: Glass) => siteGlass(new MeshStandardMaterial(), g, look)
    for (const g of values) glassMaterial(g)
    const before = glassCacheSize()
    for (let i = 0; i < 10; i++) {
      const look = i % 2 ? 'classic' : 'new'
      useLookStore.setState({ look })
      useUI.setState({ cameraMode: i % 4 === 0 ? 'plan' : 'orbit' })
      for (const g of values) drawn(look, g)
      // Edited back and forth: a pattern on, its size up and down, the tint round, frosted and back.
      for (const g of values) drawn(look, { ...g })
    }
    useLookStore.setState({ look: 'classic' })
    useUI.setState({ cameraMode: 'orbit' })
    expect(glassCacheSize()).toEqual(before)
    // One material per distinct value, one sized map per (pattern, size), one texture per pattern.
    const after = glassCacheSize()
    expect(after.textures).toBeLessThanOrEqual(after.materials)
    expect(after.patterns).toBeLessThanOrEqual(3)
  })

  it('a fresh run of distinct values adds exactly one material each, and one sized map per pattern and size', () => {
    const start = glassCacheSize()
    const values: Glass[] = [glass({ pattern: 'ribs', size: 0.137 }), glass({ pattern: 'ribs', size: 0.137, tint: 'blue' }), glass({ roughness: 0.77 })]
    for (let i = 0; i < 10; i++) for (const g of values) glassMaterial({ ...g })
    const end = glassCacheSize()
    expect(end.materials - start.materials).toBe(3)
    // The two ribbed values share their size, so their map.
    expect(end.textures - start.textures).toBe(1)
    expect(glassMaterial(values[0]).normalMap).toBe(glassMaterial(values[1]).normalMap)
  })
})

describe('block glass (SPEC v24 G1, G3)', () => {
  const block = { w: 0.235, h: 0.05, joint: 0.006 }

  it('a block grid repeats one block and its joint per tile, sharing its map with the same block', () => {
    const m = glassMaterial(glass({ pattern: 'blocks', size: 0.19, tint: 'clear', roughness: 0.2, block }))
    const map = m.normalMap!
    expect(map.repeat.x).toBeCloseTo(1 / 0.241, 9)
    expect(map.repeat.y).toBeCloseTo(1 / 0.056, 9)
    expect(map.source).toBe(blockTexture(0.006 / 0.241, 0.006 / 0.056, 0.056 / 0.241).source)
    expect(glassMaterial(glass({ pattern: 'blocks', size: 0.19, tint: 'clear', roughness: 0.2, block: { ...block } }))).toBe(m)
    expect(glassMaterial(glass({ pattern: 'blocks', size: 0.19, tint: 'clear', roughness: 0.2, block: { ...block, joint: 0.004 } }))).not.toBe(m)
  })

  it('a glass without a block draws exactly as before: the square tile of its size', () => {
    const m = glassMaterial(glass({ pattern: 'blocks', size: 0.19, tint: 'clear', roughness: 0.2 }))
    expect(m.normalMap!.repeat.x).toBeCloseTo(1 / 0.19, 9)
    expect(m.normalMap!.repeat.y).toBeCloseTo(1 / 0.19, 9)
    expect(m.normalMap!.source).toBe(patternTexture('blocks').source)
  })

  it('a block on another pattern draws nothing: its material is the ribs glass of the same size', () => {
    expect(glassMaterial(glass({ pattern: 'ribs', size: 0.04, block }))).toBe(glassMaterial(glass({ pattern: 'ribs', size: 0.04 })))
  })
})

describe('glassMaterial with a glass unit (SPEC v34 rule 7)', () => {
  const ribs = glass({ pattern: 'ribs', size: 0.02, tint: 'grey', roughness: 0 })
  const frosted = glass({ roughness: 0.6 })

  it('keeps Thin, or no unit, exactly as before: the same object', () => {
    expect(glassMaterial(ribs, { kind: 'thin' })).toBe(glassMaterial(ribs))
    expect(glassMaterial(ribs, undefined)).toBe(glassMaterial(ribs))
    expect(glassMaterial(DEFAULT_GLASS, { kind: 'thin' })).toBe(glassMaterial(DEFAULT_GLASS))
    expect(glassMaterial(ribs).thickness).toBe(PATTERN_THICKNESS.ribs)
  })

  it.each<[GlassUnit, number]>([
    [{ kind: 'single' }, 0.03],
    [{ kind: 'laminated' }, 0.03],
    [{ kind: 'double' }, 0.03],
    [{ kind: 'triple' }, 0.03],
    [{ kind: 'block' }, 0.08],
    [{ kind: 'custom', mm: 45 }, 0.045],
  ])('ribbed glass in %o bends light through the larger of 3 cm and the thickest pane: %s m', (unit, thickness) => {
    expect(glassMaterial(ribs, unit).thickness).toBeCloseTo(thickness, 12)
  })

  it.each<[GlassUnit, number]>([
    [{ kind: 'single' }, 0.01],
    [{ kind: 'laminated' }, 0.01],
    [{ kind: 'double' }, 0.01],
    [{ kind: 'block' }, 0.08],
    [{ kind: 'custom', mm: 12 }, 0.012],
  ])('frosted plain glass in %o takes the larger of 1 cm and the thickest pane: %s m', (unit, thickness) => {
    expect(glassMaterial(frosted, unit).thickness).toBeCloseTo(thickness, 12)
  })

  it('gives two openings with the same transmissive glass and units that draw differently different materials (the key holds the thickness)', () => {
    // Thin, then units whose thickness or pane count differ from each other's for this glass.
    const units: (GlassUnit | undefined)[] = [undefined, { kind: 'single' }, { kind: 'double' }, { kind: 'triple' }, { kind: 'block' }, { kind: 'custom', mm: 30 }]
    const drawn = units.map((unit) => glassMaterial(frosted, unit))
    expect(new Set(drawn).size).toBe(units.length)
    expect(glassMaterial(frosted, { kind: 'double' })).toBe(drawn[2])
    expect(glassMaterial(frosted, { kind: 'custom', mm: 30 })).toBe(drawn[5])
    expect(glassMaterial(ribs, { kind: 'block' })).not.toBe(glassMaterial(ribs, { kind: 'single' }))
    // Transmissive glass still splits by thickness alone, at one pane each.
    expect(glassMaterial(frosted, { kind: 'custom', mm: 20 })).not.toBe(glassMaterial(frosted, { kind: 'custom', mm: 21 }))
    expect(glassMaterial(frosted, { kind: 'custom', mm: 21 }).thickness).toBeCloseTo(0.021, 12)
  })

  it('keys clear glass by its pane count only: it has no transmission thickness to change', () => {
    for (const tint of ['clear', 'grey'] as const) {
      const clear = glass({ tint })
      expect(isClearGlass(clear)).toBe(true)
      // Custom 20 and Custom 21 draw the same clear slab: one material, and it is Thin's.
      expect(glassMaterial(clear, { kind: 'custom', mm: 21 })).toBe(glassMaterial(clear, { kind: 'custom', mm: 20 }))
      expect(glassMaterial(clear, { kind: 'custom', mm: 20 })).toBe(glassMaterial(clear))
      expect(glassMaterial(clear, { kind: 'block' })).toBe(glassMaterial(clear))
      // The pane count changes each pane's opacity, so it still splits.
      const [one, two, three] = [glassMaterial(clear), glassMaterial(clear, { kind: 'double' }), glassMaterial(clear, { kind: 'triple' })]
      expect(new Set([one, two, three]).size).toBe(3)
      expect(two.opacity).not.toBe(one.opacity)
    }
  })

  it('shares one material between units that draw the same: one slab no thicker than the pattern bends', () => {
    // Ribs bend through 3 cm whatever slab of up to 3 cm they are in.
    expect(glassMaterial(ribs, { kind: 'laminated' })).toBe(glassMaterial(ribs, { kind: 'single' }))
    expect(glassMaterial(ribs, { kind: 'custom', mm: 30 })).toBe(glassMaterial(ribs, { kind: 'single' }))
  })

  it('changes no shader key: a unit changes only uniforms (thickness, opacity) of the same kind of material', () => {
    for (const unit of [{ kind: 'double' }, { kind: 'block' }] as GlassUnit[]) {
      for (const g of [ribs, frosted, DEFAULT_GLASS]) {
        const thin = glassMaterial(g)
        const thick = glassMaterial(g, unit)
        expect(thick.transmission).toBe(thin.transmission)
        expect(thick.transparent).toBe(thin.transparent)
        expect(thick.depthWrite).toBe(thin.depthWrite)
        expect(thick.normalMap).toBe(thin.normalMap)
        expect(thick.customProgramCacheKey()).toBe(thin.customProgramCacheKey())
      }
    }
  })

  it('blends each pane of clear glass so the stack is as tinted as one pane', () => {
    for (const tint of ['clear', 'grey', 'bronze'] as const) {
      const one = GLASS_TINT_OPACITY[tint]
      for (const [unit, n] of [[{ kind: 'double' }, 2], [{ kind: 'triple' }, 3], [{ kind: 'block' }, 1]] as [GlassUnit, number][]) {
        const each = glassMaterial(glass({ tint }), unit).opacity
        expect(1 - (1 - each) ** n).toBeCloseTo(one, 12)
      }
    }
  })

  it('keeps transmission glass opaque-drawn, so the nearest pane of a stack hides the ones behind', () => {
    const m = glassMaterial(ribs, { kind: 'triple' })
    expect(m.transmission).toBe(1)
    expect(m.transparent).toBe(false)
    expect(m.opacity).toBe(1)
  })

  it('passes the unit through siteGlass in New only', () => {
    const classic = new MeshStandardMaterial()
    expect(siteGlass(classic, ribs, 'new', true, { kind: 'double' })).toBe(glassMaterial(ribs, { kind: 'double' }))
    expect(siteGlass(classic, ribs, 'classic', true, { kind: 'double' })).toBe(classic)
    expect(siteGlass(classic, ribs, 'new', false, { kind: 'double' })).toBe(classic)
  })
})

describe('glassInfo and paneKind (SPEC v35 rule 2)', () => {
  it.each(['none', 'ribs', 'blocks', 'hammered'] as const)('%s glass: its material says its glass value, and whether it is clear', (pattern) => {
    for (const roughness of [0, 0.3, 0.31]) {
      const value = glass({ pattern, roughness })
      const info = glassInfo(glassMaterial(value))
      expect(info).toMatchObject({ pattern, roughness })
      expect(isClearGlass(info!)).toBe(pattern === 'none' && roughness <= 0.3)
    }
  })

  it('survives the cache, adds nothing to it, and says nothing of other materials', () => {
    const value = glass({ tint: 'blue', roughness: 0.2 })
    const material = glassMaterial(value)
    const size = glassCacheSize()
    expect(glassInfo(glassMaterial({ ...value }))).toEqual(value)
    expect(glassMaterial({ ...value })).toBe(material)
    expect(glassCacheSize()).toEqual(size)
    expect(glassInfo(new MeshPhysicalMaterial())).toBeUndefined()
    // Classic's glass is not New glass.
    expect(glassInfo(siteGlass(new MeshStandardMaterial(), value, 'classic') as MeshStandardMaterial)).toBeUndefined()
  })

  const pane = (unit?: ReturnType<typeof glassUnitData>) => {
    const mesh = new Mesh()
    if (unit) mesh.userData[GLASS_UNIT] = unit
    return mesh
  }

  it('traced only for clear glass with unit data, not bent and not Block', () => {
    const clear = glassMaterial(glass({ roughness: 0.3 }))
    const double = glassUnitData('w@0', 'double', -0.01, 0.024, 0.008)
    expect(paneKind(pane(double), clear)).toBe(PANE_TRACED)
    expect(paneKind(pane(onePaneUnit('r', 0.012)), clear)).toBe(PANE_TRACED)
    // No unit data: drawn as today, never guessed.
    expect(paneKind(pane(), clear)).toBe(PANE_PASS)
    expect(paneKind(pane(onePaneUnit('b', 0.01, true)), clear)).toBe(PANE_PASS)
    expect(paneKind(pane(double), glassMaterial(glass({ roughness: 0.31 })))).toBe(PANE_PASS)
    expect(paneKind(pane(double), glassMaterial(glass({ pattern: 'ribs' })))).toBe(PANE_PASS)
    // Not New glass at all.
    expect(paneKind(pane(double), new MeshStandardMaterial())).toBe(0)
  })

  it('a Block and a Thin clear pane share one material and get different kinds', () => {
    const value = glass({ tint: 'grey' })
    const block = glassMaterial(value, { kind: 'block' })
    expect(glassMaterial(value, { kind: 'thin' })).toBe(block)
    expect(paneKind(pane(glassUnitData('a@0', 'block', 0, 0.08, 0.08)), block)).toBe(PANE_PASS)
    expect(paneKind(pane(glassUnitData('b@0', 'thin', 0, 0.01, 0.01)), block)).toBe(PANE_TRACED)
  })
})
