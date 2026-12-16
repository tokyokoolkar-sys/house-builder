import { Color, MeshPhysicalMaterial, MeshStandardMaterial, Texture, Vector2 } from 'three'
import { describe, expect, it } from 'vitest'
import { DEFAULT_GLASS } from '../../../core/constants'
import type { ColorRef, FacadeMaterialKind } from '../../../core/types'
import { surfaceMaterial } from '../../finishes/materials'
import { glassMaterial } from '../../glass/glassMaterial'
import { settleHeldCaches } from './heldCache'
import { part } from './patternTestKit'
import { FLAT, followBase, holdPatternMaterial, PATTERN_MATERIAL_MAX, patternMaterial, patternMaterialCount, shadedColor, sheetOf } from './patternMaterials'
import { holesTexture, meshTexture, PATTERN_TEXTURE_MAX, patternTextureCount } from './patternTextures'

const of = (kind: FacadeMaterialKind, color: ColorRef = '#123456') => ({ kind, color })
const rgb = (c: Color) => c.toArray().map((v) => +v.toFixed(6))

describe('a part’s material (SPEC v36 rules 7 and 15)', () => {
  it('brick, concrete and painted wear today’s wall finishes, in white', () => {
    expect(patternMaterial(of('brick'), 'new')).toBe(surfaceMaterial('wall', { kind: 'brick', color: '#ffffff' }))
    expect(patternMaterial(of('concrete'), 'classic')).toBe(surfaceMaterial('wall', { kind: 'concrete', color: '#ffffff' }))
    expect(patternMaterial(of('painted'), 'new')).toBe(surfaceMaterial('wall', { kind: 'plaster', color: '#ffffff' }))
  })

  it('the other solids are flat white colours with their own roughness and metalness, one per kind', () => {
    for (const kind of ['terracotta', 'corten', 'aluminium', 'timber', 'grc'] as const) {
      const material = patternMaterial(of(kind), 'new') as MeshStandardMaterial
      expect(material).toBeInstanceOf(MeshStandardMaterial)
      expect([material.roughness, material.metalness]).toEqual(FLAT[kind])
      expect(rgb(material.color)).toEqual([1, 1, 1])
      expect(material.map).toBeNull()
      expect(patternMaterial(of(kind, '#ff0000'), 'classic')).toBe(material)
    }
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
