import { Color, MeshPhysicalMaterial, MeshStandardMaterial } from 'three'
import { describe, expect, it } from 'vitest'
import { DEFAULT_GLASS } from '../../../core/constants'
import type { ColorRef, FacadeMaterialKind } from '../../../core/types'
import { surfaceMaterial } from '../../finishes/materials'
import { glassMaterial } from '../../glass/glassMaterial'
import { part } from './patternTestKit'
import { FLAT, patternMaterial, shadedColor, sheetOf } from './patternMaterials'
import { holesTexture, meshTexture } from './patternTextures'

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
