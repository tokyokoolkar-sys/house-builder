// v35 traced glass (design section 1, B): the hit records, pane records and shading entries, word by word as layout.ts
// lays them out, and the late-map and unreadable-picture rules.
import { BoxGeometry, BufferGeometry, Color, DataTexture, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Texture, Vector4 } from 'three'
import { packOct16 } from 'three-mesh-bvh/src/webgpu/utils/packBVHBufferUtils.js'
import { describe, expect, it } from 'vitest'
import { DEFAULT_GLASS } from '../../../core/constants'
import { glassMaterial } from '../../../features/glass/glassMaterial'
import { GLASS_TINT_OPACITY } from '../../../features/glass/tints'
import type { TextureLayers } from './contract'
import { noLayers } from './contract'
import { HIT, HIT_FLAGS, HIT_WORDS, PANE, PANE_WORDS, SHADING, SHADING_WORDS } from './layout'
import { mergeGlass } from './proxy'
import { CATALOG_SHOWN } from '../../../features/catalog/nodeSlots'
import { layerMemory, packShading, writeHitRecord, writePaneRecord } from './records'
import { glassUnitData, unitUserData } from './unitData'

/** TextureLayers whose layers a test sets: a layer per texture, -1 (filling) for the rest, unreadable ones listed. */
function layersOf(layer: Map<Texture, number>, unreadable = new Set<Texture>()): TextureLayers {
  return { ...noLayers, layerOf: (texture) => (texture ? (layer.get(texture) ?? -1) : -1), readable: (texture) => !unreadable.has(texture) }
}

const words = (records: Float32Array) => ({ f32: records, u32: new Uint32Array(records.buffer), i32: new Int32Array(records.buffer) })

function texture(mean?: [number, number, number]) {
  const t = new DataTexture(new Uint8Array(4), 1, 1)
  if (mean) t.userData.meanLinear = mean
  return t
}

describe('writeHitRecord', () => {
  it('v40: a surface showing a catalog texture is seen in its mean, with no layers (its maps take none)', () => {
    const map = texture([0.2, 0.1, 0.05])
    const normalMap = texture()
    const material = new MeshStandardMaterial({ color: 0xffffff, map, normalMap })
    material.userData[CATALOG_SHOWN] = true
    const mesh = new Mesh(new BoxGeometry(), material)
    mesh.updateMatrixWorld()
    const records = new Float32Array(HIT_WORDS)
    const asked: Texture[] = []
    const layers: TextureLayers = { ...noLayers, layerOf: (t) => (t && asked.push(t), 7), readable: () => true }
    expect(writeHitRecord(records, 0, { object: mesh, instance: 0, group: 0, shadingOffset: 0 }, layers, layerMemory())).toBe('flat')
    const { f32, i32 } = words(records)
    expect([i32[HIT.albedoLayer], i32[HIT.normalLayer]]).toEqual([-1, -1])
    expect([...f32.slice(0, 3)]).toEqual([0.2, 0.1, 0.05].map((v) => expect.closeTo(v, 6)))
    expect(f32[HIT.meanFallback]).toBe(1)
    expect(asked).toEqual([])
  })

  it('writes every field of a textured, emissive, vertex-coloured object at its offset', () => {
    const map = texture()
    map.repeat.set(2, 3)
    map.offset.set(0.1, 0.2)
    const normalMap = texture()
    const material = new MeshStandardMaterial({ color: 0x336699, roughness: 0.4, metalness: 0.2, emissive: 0x808000, emissiveIntensity: 2, map, normalMap, vertexColors: true })
    material.normalScale.set(0.5, 0.7)
    const geometry = new BoxGeometry()
    geometry.setAttribute('color', new Float32BufferAttribute(new Float32Array(geometry.attributes.position.count * 3).fill(1), 3))
    const mesh = new Mesh(geometry, material)
    mesh.updateMatrixWorld()
    const records = new Float32Array(HIT_WORDS * 3)
    const outcome = writeHitRecord(records, HIT_WORDS, { object: mesh, instance: 0, group: 0, shadingOffset: 123 }, layersOf(new Map([[map, 3], [normalMap, 5]])), layerMemory())
    expect(outcome).toBe('textured')
    const { f32, u32, i32 } = words(records)
    const at = HIT_WORDS
    expect([...f32.slice(at, at + 3)]).toEqual([material.color.r, material.color.g, material.color.b].map((v) => expect.closeTo(v, 6)))
    expect(u32[at + HIT.flags]).toBe(HIT_FLAGS.vertexColours)
    expect([i32[at + HIT.albedoLayer], i32[at + HIT.normalLayer]]).toEqual([3, 5])
    expect([...f32.slice(at + HIT.normalScale, at + HIT.normalScale + 2)]).toEqual([0.5, 0.7].map((v) => expect.closeTo(v, 6)))
    expect([...f32.slice(at + HIT.repeat, at + HIT.repeat + 2)]).toEqual([2, 3])
    expect([...f32.slice(at + HIT.offset, at + HIT.offset + 2)]).toEqual([0.1, 0.2].map((v) => expect.closeTo(v, 6)))
    expect([f32[at + HIT.roughness], f32[at + HIT.metalness]]).toEqual([0.4, 0.2].map((v) => expect.closeTo(v, 6)))
    expect([u32[at + HIT.shadingOffset], f32[at + HIT.meanFallback]]).toEqual([123, 0])
    const emissive = new Color(0x808000).multiplyScalar(2)
    expect([...f32.slice(at + HIT.emissive, at + HIT.emissive + 4)]).toEqual([emissive.r, emissive.g, emissive.b, 0].map((v) => expect.closeTo(v, 6)))
    // Nothing outside its own words.
    expect(f32.slice(0, HIT_WORDS).every((v) => v === 0)).toBe(true)
    expect(f32.slice(2 * HIT_WORDS).every((v) => v === 0)).toBe(true)
  })

  it('a plain material: no layers, repeat 1, no flags; its uv transform as three applies it round the centre', () => {
    const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ color: 0xffffff, side: DoubleSide }))
    mesh.updateMatrixWorld()
    const records = new Float32Array(HIT_WORDS)
    writeHitRecord(records, 0, { object: mesh, instance: 0, group: 0, shadingOffset: 0 }, noLayers, layerMemory())
    const { f32, u32, i32 } = words(records)
    expect([i32[HIT.albedoLayer], i32[HIT.normalLayer], f32[HIT.repeat], f32[HIT.repeat + 1], f32[HIT.normalScale]]).toEqual([-1, -1, 1, 1, 1])
    expect(u32[HIT.flags]).toBe(1)
    const map = texture()
    map.repeat.set(2, 2)
    map.center.set(0.5, 0.5)
    ;(mesh.material as MeshStandardMaterial).map = map
    writeHitRecord(records, 0, { object: mesh, instance: 0, group: 0, shadingOffset: 0 }, layersOf(new Map([[map, 0]])), layerMemory())
    expect([f32[HIT.offset], f32[HIT.offset + 1]]).toEqual([-0.5, -0.5])
    // Mirrored: the winding's front turned over.
    const mirrored = new Mesh(new BoxGeometry(), new MeshStandardMaterial())
    mirrored.scale.set(1, -1, 1)
    mirrored.updateMatrixWorld()
    writeHitRecord(records, 0, { object: mirrored, instance: 0, group: 0, shadingOffset: 0 }, noLayers, layerMemory())
    expect(u32[HIT.flags] & HIT_FLAGS.sidesMask).toBe(2)
  })

  it("the glass proxy: its flag bit, both sides, no maps, its shading offset", () => {
    const records = new Float32Array(HIT_WORDS)
    writeHitRecord(records, 0, { object: new Mesh(new BoxGeometry()), instance: 0, group: 0, shadingOffset: 77, proxy: true }, noLayers, layerMemory())
    const { u32, i32 } = words(records)
    expect(u32[HIT.flags]).toBe(1 | HIT_FLAGS.proxy)
    expect([i32[HIT.albedoLayer], i32[HIT.normalLayer], u32[HIT.shadingOffset]]).toEqual([-1, -1, 77])
  })

  it("takes the instance's colour and matrix, and a group's own material", () => {
    const material = new MeshStandardMaterial({ color: 0x808080 })
    const instanced = new InstancedMesh(new BoxGeometry(), material, 2)
    instanced.setColorAt(0, new Color(1, 1, 1))
    instanced.setColorAt(1, new Color(1, 0, 0))
    instanced.setMatrixAt(1, new Matrix4().makeScale(-1, 1, 1))
    instanced.updateMatrixWorld()
    const records = new Float32Array(HIT_WORDS * 2)
    for (const instance of [0, 1]) writeHitRecord(records, instance * HIT_WORDS, { object: instanced, instance, group: 0, shadingOffset: 0 }, noLayers, layerMemory())
    const { f32, u32 } = words(records)
    expect([...f32.slice(HIT_WORDS, HIT_WORDS + 3)]).toEqual([material.color.r, 0, 0].map((v) => expect.closeTo(v, 6)))
    expect([u32[HIT.flags], u32[HIT_WORDS + HIT.flags]]).toEqual([0, 2])
    const geometry = new BoxGeometry()
    const grouped = new Mesh(geometry, [new MeshStandardMaterial({ color: 0xff0000, roughness: 0.1 }), new MeshStandardMaterial({ color: 0x0000ff, roughness: 0.9 })])
    grouped.updateMatrixWorld()
    const group = geometry.groups.findIndex((g) => g.materialIndex === 1)
    writeHitRecord(records, 0, { object: grouped, instance: 0, group, shadingOffset: 0 }, noLayers, layerMemory())
    expect([f32[0], f32[2], f32[HIT.roughness]]).toEqual([0, 1, expect.closeTo(0.9, 6)])
  })

  it('a map still filling keeps the layer its record had (a late photo), and takes its own once it lands', () => {
    const drawn = texture()
    const material = new MeshStandardMaterial({ map: drawn })
    const mesh = new Mesh(new BoxGeometry(), material)
    mesh.updateMatrixWorld()
    const memory = layerMemory()
    const layer = new Map([[drawn, 4]])
    const records = new Float32Array(HIT_WORDS)
    const hit = { object: mesh, instance: 0, group: 0, shadingOffset: 0 }
    const { f32, i32 } = words(records)
    expect(writeHitRecord(records, 0, hit, layersOf(layer), memory)).toBe('textured')
    expect(i32[HIT.albedoLayer]).toBe(4)
    const photo = texture()
    material.map = photo
    expect(writeHitRecord(records, 0, hit, layersOf(layer), memory)).toBe('held')
    expect([i32[HIT.albedoLayer], f32[HIT.meanFallback]]).toEqual([4, 0])
    layer.set(photo, 9)
    expect(writeHitRecord(records, 0, hit, layersOf(layer), memory)).toBe('textured')
    expect(i32[HIT.albedoLayer]).toBe(9)
  })

  it('a picture that cannot be read (or is filling with no layer before it) gives its mean colour and the fallback flag', () => {
    const map = texture([0.5, 0.25, 0.125])
    const material = new MeshStandardMaterial({ color: 0xffffff, map })
    const mesh = new Mesh(new BoxGeometry(), material)
    mesh.updateMatrixWorld()
    const records = new Float32Array(HIT_WORDS)
    const hit = { object: mesh, instance: 0, group: 0, shadingOffset: 0 }
    const { f32, i32 } = words(records)
    for (const layers of [layersOf(new Map(), new Set([map])), layersOf(new Map())]) {
      records.fill(0)
      expect(writeHitRecord(records, 0, hit, layers, layerMemory())).toBe('flat')
      expect([...f32.slice(0, 3)]).toEqual([0.5, 0.25, 0.125])
      expect([i32[HIT.albedoLayer], f32[HIT.meanFallback]]).toEqual([-1, 1])
    }
  })
})

describe('writePaneRecord', () => {
  it("writes a Double pane's tint, kind, one pane's opacity, its unit, z, half depth, roughness and centre", () => {
    const material = glassMaterial({ ...DEFAULT_GLASS, tint: 'grey', roughness: 0.2 }, { kind: 'double' })
    const unit = glassUnitData('w1@0', 'double', 0.008, 0.024, 0.008)
    const mesh = new Mesh(new BoxGeometry(1, 1, 0.004), material)
    mesh.userData = unitUserData(unit)
    mesh.position.set(1, 2, 3)
    const root = new Group()
    root.add(mesh)
    root.updateMatrixWorld(true)
    const pane = mergeGlass([mesh])!.panes[0]
    const records = new Float32Array(PANE_WORDS * 2)
    writePaneRecord(records, PANE_WORDS, pane)
    const { f32, u32 } = words(records)
    const at = PANE_WORDS
    expect([...f32.slice(at, at + 3)]).toEqual([material.color.r, material.color.g, material.color.b].map((v) => expect.closeTo(v, 6)))
    expect(u32[at + PANE.kind]).toBe(1)
    // The material blends two panes to one pane's tint; the record holds one pane's.
    expect(f32[at + PANE.opacity]).toBeCloseTo(GLASS_TINT_OPACITY.grey, 6)
    expect(material.opacity).not.toBeCloseTo(GLASS_TINT_OPACITY.grey, 3)
    expect([f32[at + PANE.glass], f32[at + PANE.depth], u32[at + PANE.unitId]]).toEqual([expect.closeTo(0.008, 6), expect.closeTo(0.024, 6), 1])
    expect([f32[at + PANE.z], f32[at + PANE.half], f32[at + PANE.roughness]]).toEqual([0.008, 0.002, 0.2].map((v) => expect.closeTo(v, 6)))
    expect([...f32.slice(at + PANE.centre, at + PANE.centre + 4)]).toEqual([1, 2, 3, 0])
    expect(f32.slice(0, PANE_WORDS).every((v) => v === 0)).toBe(true)
  })
})

describe('packShading', () => {
  it("writes each vertex's uv, oct16 normal and colour from the range's start, white without colours", () => {
    const geometry = new BoxGeometry()
    const count = geometry.attributes.position.count
    const target = new Uint32Array((count + 3) * SHADING_WORDS)
    packShading(target, 3, geometry, { vertexStart: 0, vertexCount: count })
    const f32 = new Float32Array(target.buffer)
    for (let i = 0; i < count; i++) {
      const at = (3 + i) * SHADING_WORDS
      expect([f32[at + SHADING.uvX], f32[at + SHADING.uvY]]).toEqual([geometry.attributes.uv.getX(i), geometry.attributes.uv.getY(i)])
      const n = geometry.attributes.normal
      expect(target[at + SHADING.normal]).toBe(packOct16(new Vector4(n.getX(i), n.getY(i), n.getZ(i), 1)))
      expect(target[at + SHADING.colour]).toBe(0xffffffff)
    }
    expect(target.slice(0, 3 * SHADING_WORDS).every((v) => v === 0)).toBe(true)
    // Vertex colours as rgba8 (x the low byte), from a range starting part way.
    const coloured = new BufferGeometry()
    coloured.setAttribute('position', new Float32BufferAttribute(new Float32Array(9), 3))
    coloured.setAttribute('color', new Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0.5, 1], 3))
    const two = new Uint32Array(2 * SHADING_WORDS)
    packShading(two, 0, coloured, { vertexStart: 1, vertexCount: 2 })
    expect([two[SHADING.colour], two[SHADING_WORDS + SHADING.colour]]).toEqual([0xff00ff00, (0xff000000 | (255 << 16) | (128 << 8)) >>> 0])
  })

  it("holds the glass proxy's pane index in the last word", () => {
    const a = new Mesh(new BoxGeometry(1, 1, 0.01), glassMaterial(DEFAULT_GLASS))
    const b = a.clone()
    b.position.x = 2
    a.updateMatrixWorld()
    b.updateMatrixWorld()
    const geometry = mergeGlass([a, b])!.mesh.geometry
    const count = geometry.attributes.position.count
    const target = new Uint32Array(count * SHADING_WORDS)
    packShading(target, 0, geometry, { vertexStart: 0, vertexCount: count })
    expect(target[SHADING.paneIndex]).toBe(0)
    expect(target[(count - 1) * SHADING_WORDS + SHADING.paneIndex]).toBe(1)
  })
})
