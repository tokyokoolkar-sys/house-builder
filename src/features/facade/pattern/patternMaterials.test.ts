import { Color, MeshPhysicalMaterial, MeshStandardMaterial, Texture, Vector2 } from 'three'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_GLASS } from '../../../core/constants'
import { useLookStore } from '../../../core/look'
import type { ColorRef, FacadeMaterialKind } from '../../../core/types'
import { textureMean } from '../../../scene/gi/albedo'
import { surfaceMaterial } from '../../finishes/materials'
import { glassMaterial } from '../../glass/glassMaterial'
import { settleHeldCaches } from './heldCache'
import { part } from './patternTestKit'
import { FLAT, followBase, holdPatternMaterial, PATTERN_MATERIAL_MAX, patternMaterial, patternMaterialCount, shadedColor, sheetOf } from './patternMaterials'
import { DRAWN_KINDS, finishMap, finishMean, finishNormal } from './patternFinishes'
import { holesTexture, meshTexture, PATTERN_TEXTURE_MAX, patternTextureCount } from './patternTextures'

// The wall finishes these share are Classic's, and a page starts with New since v51.
beforeEach(() => useLookStore.setState({ look: 'classic' }))

const of = (kind: FacadeMaterialKind, color: ColorRef = '#123456') => ({ kind, color })
const rgb = (c: Color) => c.toArray().map((v) => +v.toFixed(6))

describe('a part’s material (SPEC v36 rules 7 and 15)', () => {
  it('brick, concrete and painted wear today’s wall finishes, in white', () => {
    expect(patternMaterial(of('brick'), 'new')).toBe(surfaceMaterial('wall', { kind: 'brick', color: '#ffffff' }))
    expect(patternMaterial(of('concrete'), 'classic')).toBe(surfaceMaterial('wall', { kind: 'concrete', color: '#ffffff' }))
    expect(patternMaterial(of('painted'), 'new')).toBe(surfaceMaterial('wall', { kind: 'plaster', color: '#ffffff' }))
  })

  it('the other solids wear their drawn finishes, the same map in both looks, New’s normal map in New, one per kind and look', () => {
    for (const kind of DRAWN_KINDS) {
      const material = patternMaterial(of(kind), 'new') as MeshStandardMaterial
      const classic = patternMaterial(of(kind), 'classic') as MeshStandardMaterial
      for (const m of [material, classic]) {
        expect(m).toBeInstanceOf(MeshStandardMaterial)
        expect([m.roughness, m.metalness]).toEqual(FLAT[kind])
        expect(m.map).toBe(finishMap(kind))
        expect(m.vertexColors).toBe(false)
      }
      expect(material.normalMap).toBe(finishNormal(kind))
      expect(classic.normalMap).toBeNull()
      expect(patternMaterial(of(kind, '#ff0000'), 'new')).toBe(material)
      expect(patternMaterial(of(kind, '#ff0000'), 'classic')).toBe(classic)
      expect(classic).not.toBe(material)
    }
  })

  it('a drawn finish is made in white raised by its map’s mean: a chosen colour reads as chosen, to bounced light too', () => {
    for (const kind of DRAWN_KINDS) {
      for (const look of ['new', 'classic'] as const) {
        const material = patternMaterial(of(kind), look) as MeshStandardMaterial
        const [r, g, b] = material.color.toArray()
        expect(r).toBeCloseTo(1 / finishMean(kind), 9)
        expect([g, b]).toEqual([r, r])
        // What bounced light reads (colour × the map's mean), at once: white, so an instance colour multiplies to itself.
        const mean = textureMean(material.map!)!
        expect(mean.map((m) => m * r)).toEqual([expect.closeTo(1, 9), expect.closeTo(1, 9), expect.closeTo(1, 9)])
      }
    }
  })

  it('a cut copy and a sheet of a drawn kind keep its map, and follow it', () => {
    for (const kind of DRAWN_KINDS) {
      const base = patternMaterial(of(kind), 'new') as MeshStandardMaterial
      const cut = patternMaterial(of(kind), 'new', { vertexColors: true }) as MeshStandardMaterial
      expect(cut).not.toBe(base)
      expect(cut.vertexColors).toBe(true)
      expect([cut.map, cut.normalMap, cut.color.getHex()]).toEqual([base.map, base.normalMap, base.color.getHex()])
      const woven = patternMaterial(of(kind), 'classic', { sheet: { kind: 'mesh' } }) as MeshStandardMaterial
      expect([woven.map, woven.normalMap, woven.alphaMap, woven.alphaTest]).toEqual([finishMap(kind), null, meshTexture(), 0.5])
    }
    const base = patternMaterial(of('timber'), 'new') as MeshStandardMaterial
    const cut = patternMaterial(of('timber'), 'new', { vertexColors: true }) as MeshStandardMaterial
    const map = base.map
    try {
      base.map = new Texture()
      followBase(cut)
      expect(cut.map).toBe(base.map)
      expect(cut.vertexColors).toBe(true)
    } finally {
      base.map = map
      followBase(cut)
    }
    expect(cut.map).toBe(finishMap('timber'))
  })

  it('brick, concrete, painted, glass and their sheets and cut copies are as before the drawn finishes came (SPEC v36 rule 15)', () => {
    // Recorded from these materials before the drawn finishes: type, colour, roughness, metalness, whether there is a
    // map, a normal map and an alpha map, alpha test, vertex colours, opacity, transparent.
    const sheet = sheetOf(part({ kind: 'panel', holes: { shape: 'round', pitch: 0.04, open: 0.3 } }), null)!
    const options = { '{}': {}, '{"vertexColors":true': { vertexColors: true }, '{"sheet":{"kind":"ho': { sheet }, '{"sheet":{"kind":"me': { sheet: { kind: 'mesh' as const } } }
    const now: Record<string, string> = {}
    for (const look of ['new', 'classic'] as const) {
      for (const kind of ['brick', 'concrete', 'painted', 'glass'] as const) {
        for (const [name, option] of Object.entries(options)) {
          const m = patternMaterial(of(kind), look, option) as MeshStandardMaterial & { alphaMap: Texture | null }
          const fields = [m.type.replace('Material', ''), m.color.toArray().map((v) => +v.toFixed(6)).join(' '), m.roughness, m.metalness]
          now[[look, kind, name].join('|')] = [...fields, +!!m.map, +!!m.normalMap, +!!m.alphaMap, m.alphaTest, +m.vertexColors, m.opacity, +m.transparent].join(',')
          // The very maps: the wall finish's for brick and concrete, the sheet's holes or weave.
          if (kind === 'brick' || kind === 'concrete') expect(m.map).toBe(surfaceMaterial('wall', { kind, color: '#ffffff' }).map)
          if ('sheet' in option) expect(m.alphaMap).toBe(option.sheet.kind === 'mesh' ? meshTexture() : holesTexture('round', 0.04, 0.3))
        }
      }
    }
    expect(now).toEqual({
    "new|brick|{}": "MeshStandard,1 1 1,0.95,0,1,0,0,0,0,1,0",
    "new|brick|{\"vertexColors\":true": "MeshStandard,1 1 1,0.95,0,1,0,0,0,1,1,0",
    "new|brick|{\"sheet\":{\"kind\":\"ho": "MeshStandard,1 1 1,0.95,0,1,0,1,0.5,0,1,0",
    "new|brick|{\"sheet\":{\"kind\":\"me": "MeshStandard,1 1 1,0.95,0,1,0,1,0.5,0,1,0",
    "new|concrete|{}": "MeshStandard,1 1 1,0.93,0,1,0,0,0,0,1,0",
    "new|concrete|{\"vertexColors\":true": "MeshStandard,1 1 1,0.93,0,1,0,0,0,1,1,0",
    "new|concrete|{\"sheet\":{\"kind\":\"ho": "MeshStandard,1 1 1,0.93,0,1,0,1,0.5,0,1,0",
    "new|concrete|{\"sheet\":{\"kind\":\"me": "MeshStandard,1 1 1,0.93,0,1,0,1,0.5,0,1,0",
    "new|painted|{}": "MeshStandard,1 1 1,0.92,0,0,0,0,0,0,1,0",
    "new|painted|{\"vertexColors\":true": "MeshStandard,1 1 1,0.92,0,0,0,0,0,1,1,0",
    "new|painted|{\"sheet\":{\"kind\":\"ho": "MeshStandard,1 1 1,0.92,0,0,0,1,0.5,0,1,0",
    "new|painted|{\"sheet\":{\"kind\":\"me": "MeshStandard,1 1 1,0.92,0,0,0,1,0.5,0,1,0",
    "new|glass|{}": "MeshPhysical,0.806952 0.887923 0.904661,0.05,0,0,0,0,0,0,0.18,1",
    "new|glass|{\"vertexColors\":true": "MeshPhysical,0.806952 0.887923 0.904661,0.05,0,0,0,0,0,1,0.18,1",
    "new|glass|{\"sheet\":{\"kind\":\"ho": "MeshPhysical,0.806952 0.887923 0.904661,0.05,0,0,0,1,0.5,0,0.18,1",
    "new|glass|{\"sheet\":{\"kind\":\"me": "MeshPhysical,0.806952 0.887923 0.904661,0.05,0,0,0,1,0.5,0,0.18,1",
    "classic|brick|{}": "MeshStandard,1 1 1,0.95,0,1,0,0,0,0,1,0",
    "classic|brick|{\"vertexColors\":true": "MeshStandard,1 1 1,0.95,0,1,0,0,0,1,1,0",
    "classic|brick|{\"sheet\":{\"kind\":\"ho": "MeshStandard,1 1 1,0.95,0,1,0,1,0.5,0,1,0",
    "classic|brick|{\"sheet\":{\"kind\":\"me": "MeshStandard,1 1 1,0.95,0,1,0,1,0.5,0,1,0",
    "classic|concrete|{}": "MeshStandard,1 1 1,0.93,0,1,0,0,0,0,1,0",
    "classic|concrete|{\"vertexColors\":true": "MeshStandard,1 1 1,0.93,0,1,0,0,0,1,1,0",
    "classic|concrete|{\"sheet\":{\"kind\":\"ho": "MeshStandard,1 1 1,0.93,0,1,0,1,0.5,0,1,0",
    "classic|concrete|{\"sheet\":{\"kind\":\"me": "MeshStandard,1 1 1,0.93,0,1,0,1,0.5,0,1,0",
    "classic|painted|{}": "MeshStandard,1 1 1,0.92,0,0,0,0,0,0,1,0",
    "classic|painted|{\"vertexColors\":true": "MeshStandard,1 1 1,0.92,0,0,0,0,0,1,1,0",
    "classic|painted|{\"sheet\":{\"kind\":\"ho": "MeshStandard,1 1 1,0.92,0,0,0,1,0.5,0,1,0",
    "classic|painted|{\"sheet\":{\"kind\":\"me": "MeshStandard,1 1 1,0.92,0,0,0,1,0.5,0,1,0",
    "classic|glass|{}": "MeshStandard,0.62396 0.791298 0.863157,0.85,0,0,0,0,0,0,0.35,1",
    "classic|glass|{\"vertexColors\":true": "MeshStandard,0.62396 0.791298 0.863157,0.85,0,0,0,0,0,1,0.35,1",
    "classic|glass|{\"sheet\":{\"kind\":\"ho": "MeshStandard,0.62396 0.791298 0.863157,0.85,0,0,0,1,0.5,0,0.35,1",
    "classic|glass|{\"sheet\":{\"kind\":\"me": "MeshStandard,0.62396 0.791298 0.863157,0.85,0,0,0,1,0.5,0,0.35,1"
  })
  })

  it('glass is New glass in New, Classic’s own in Classic', () => {
    expect(patternMaterial(of('glass'), 'new')).toBe(glassMaterial(DEFAULT_GLASS))
    const classic = patternMaterial(of('glass'), 'classic')
    expect(classic).not.toBeInstanceOf(MeshPhysicalMaterial)
    expect(classic.transparent).toBe(true)
  })

  it('a sheet is a copy of its kind’s material, alpha-tested with its holes or weave, kept per sheet and look', () => {
    const sheet = sheetOf(part({ kind: 'panel', holes: { shape: 'round', pitch: 0.04, open: 0.3 } }), null)!
    const holes = patternMaterial(of('aluminium'), 'new', { sheet }) as MeshStandardMaterial
    expect(holes).not.toBe(patternMaterial(of('aluminium'), 'new'))
    expect(holes.alphaMap).toBe(holesTexture('round', 0.04, 0.3))
    expect(holes.alphaTest).toBe(0.5)
    expect(patternMaterial(of('aluminium', '#000000'), 'new', { sheet: { ...sheet } })).toBe(holes)
    expect(patternMaterial(of('aluminium'), 'classic', { sheet })).not.toBe(holes)
    const woven = patternMaterial(of('corten'), 'new', { sheet: { kind: 'mesh' } }) as MeshStandardMaterial
    expect(woven.alphaMap).toBe(meshTexture())
  })

  it('a cut copy’s material takes vertex colours', () => {
    const material = patternMaterial(of('brick'), 'new', { vertexColors: true })
    expect(material.vertexColors).toBe(true)
    expect(patternMaterial(of('brick'), 'new').vertexColors).toBe(false)
  })

  it('a panel’s sheet takes the open rule’s ratio when one sets it, at its bin; a panel without holes is solid', () => {
    const panel = part({ kind: 'panel', holes: { shape: 'square', pitch: 0.05, open: 0.3 } })
    expect(sheetOf(panel, null)).toEqual({ kind: 'holes', shape: 'square', pitch: 0.05, open: 0.3 })
    expect(sheetOf(panel, 0.52)).toEqual({ kind: 'holes', shape: 'square', pitch: 0.05, open: 0.5 })
    expect(sheetOf(part({ kind: 'panel' }), 0.5)).toBeNull()
    expect(sheetOf(part({ kind: 'mesh' }), 0.2)).toEqual({ kind: 'mesh' })
    expect(sheetOf(part(), 0.5)).toBeNull()
  })
})

describe('a variant follows its shared material', () => {
  it('a photo map put on the shared brick after the cut-copy variant exists shows on the variant', () => {
    const base = patternMaterial(of('brick'), 'new') as MeshStandardMaterial
    const cut = patternMaterial(of('brick'), 'new', { vertexColors: true }) as MeshStandardMaterial
    const [map, normalMap, color, normalScale] = [base.map, base.normalMap, base.color.clone(), base.normalScale.clone()]
    try {
      // As the photo setting puts its maps in: slots and colour only, no rebuild asked for.
      const photo = new Texture()
      const photoNormal = new Texture()
      base.map = photo
      base.normalMap = photoNormal
      base.normalScale.set(1, 1)
      base.color.setRGB(2, 1.5, 1)
      followBase(cut)
      expect(cut.map).toBe(photo)
      expect(cut.normalMap).toBe(photoNormal)
      expect(rgb(cut.color)).toEqual(rgb(base.color))
      expect(cut.vertexColors).toBe(true)
      // And back, through the material asked for again.
      base.map = map
      base.color.copy(color)
      expect(patternMaterial(of('brick'), 'new', { vertexColors: true })).toBe(cut)
      expect(cut.map).toBe(map)
      expect(rgb(cut.color)).toEqual(rgb(color))
    } finally {
      base.map = map
      base.normalMap = normalMap
      base.color.copy(color)
      base.normalScale.copy(normalScale as Vector2)
    }
  })

  it('a sheet keeps its holes and alpha test when it follows', () => {
    const sheet = sheetOf(part({ kind: 'panel', holes: { shape: 'square', pitch: 0.06, open: 0.4 } }), null)!
    const holes = patternMaterial(of('painted'), 'new', { sheet }) as MeshStandardMaterial
    const base = patternMaterial(of('painted'), 'new') as MeshStandardMaterial
    const version = holes.version
    base.needsUpdate = true
    followBase(holes)
    expect(holes.version).toBeGreaterThan(version)
    expect(holes.alphaMap).toBe(holesTexture('square', 0.06, 0.4))
    expect(holes.alphaTest).toBe(0.5)
    // Unchanged since: nothing is redone.
    const after = holes.version
    followBase(holes)
    expect(holes.version).toBe(after)
  })
})

describe('the kept materials and textures (SPEC v36 rule 7, the cell editor dragging a pitch)', () => {
  it('keep at most PATTERN_MATERIAL_MAX variants and PATTERN_TEXTURE_MAX textures nobody holds, never disposing a held one', () => {
    const sheetAt = (pitch: number) => sheetOf(part({ kind: 'panel', holes: { shape: 'round', pitch, open: 0.3 } }), null)!
    const held = patternMaterial(of('timber'), 'new', { sheet: sheetAt(0.0301) }) as MeshStandardMaterial
    const release = holdPatternMaterial(held)
    let disposed = false
    held.addEventListener('dispose', () => void (disposed = true))
    for (let i = 0; i < 3 * PATTERN_MATERIAL_MAX; i++) patternMaterial(of('timber'), 'new', { sheet: sheetAt(0.031 + i * 0.0001) })
    // Nothing is swept before a whole settle has passed unused (heldCache); a texture's last user goes one settle earlier.
    for (let i = 0; i < 4; i++) settleHeldCaches()
    expect(patternMaterialCount()).toBeLessThanOrEqual(PATTERN_MATERIAL_MAX)
    expect(patternTextureCount()).toBeLessThanOrEqual(PATTERN_TEXTURE_MAX)
    expect(disposed).toBe(false)
    expect(patternMaterial(of('timber'), 'new', { sheet: sheetAt(0.0301) })).toBe(held)
    expect(held.alphaMap).toBe(holesTexture('round', 0.0301, 0.3))
    release()
    for (let i = 0; i < 2 * PATTERN_MATERIAL_MAX; i++) patternMaterial(of('timber'), 'new', { sheet: sheetAt(0.05 + i * 0.0001) })
    for (let i = 0; i < 2; i++) settleHeldCaches()
    expect(disposed).toBe(true)
  })
})

describe('shade (SPEC v36 rule 2)', () => {
  const base = new Color('#806040')
  it('none keeps the colour; −1 is black and +1 white', () => {
    expect(rgb(shadedColor('#806040', 0))).toEqual(rgb(base))
    expect(rgb(shadedColor('#806040', -1))).toEqual([0, 0, 0])
    expect(rgb(shadedColor('#806040', 1))).toEqual([1, 1, 1])
  })
  it('a fraction moves the colour toward black or white by that much (linear)', () => {
    expect(rgb(shadedColor('#806040', -0.25))).toEqual(rgb(base.clone().multiplyScalar(0.75)))
    expect(rgb(shadedColor('#806040', 0.5))).toEqual(rgb(base.clone().lerp(new Color(1, 1, 1), 0.5)))
  })
  it('reads palette colours', () => {
    expect(rgb(shadedColor('chalk', 0))).not.toEqual([0, 0, 0])
  })
})
