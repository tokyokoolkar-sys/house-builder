// v43 (SPEC v43 phase 3, J1): the seam check's reader, on three's own objects.
import { BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Texture } from 'three'
import { describe, expect, it } from 'vitest'
import { UV_KEYS, CATALOG_SHOWN } from '../features/catalog/nodeSlots'
import { sceneFaces } from './fitCheck'

/** One upright square, 1 m by 1 m in the x/y plane at z = 0, as two triangles, its uv from 0 to 1 each way. */
function square(): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0], 3))
  g.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2))
  return g
}

/** A mesh standing for a wall, as the scene picks one. */
function picked(mesh: Mesh, id = 'w1'): Group {
  const group = new Group()
  group.userData.pick = { selection: { kind: 'wall', id } }
  group.add(mesh)
  return group
}

const close = (values: ArrayLike<number> | null) => (values ? Array.from(values, (v) => Math.round(v * 1e6) / 1e6) : null)

describe('sceneFaces (v43 J1): each part’s faces with its paint and texture place', () => {
  it('reads a map’s repeat and turn (three’s uv matrix) into tiles, and names the paint by what is drawn', () => {
    const map = new Texture()
    map.repeat.set(2, 3)
    map.rotation = Math.PI / 2
    const material = new MeshStandardMaterial({ color: 0x8a7f73, roughness: 0.92, metalness: 0, map })
    const { faces } = sceneFaces(picked(new Mesh(square(), material)), [])
    expect(faces).toHaveLength(1)
    expect(faces[0].key).toBe('wall:w1')
    expect(faces[0].paint).toBe(`8a7f73|0.92|0|${map.source.uuid}`)
    // u' = 2 (cos·u + sin·v) = 2v, v' = 3 (cos·v − sin·u) = −3u: corner (1, 0) of the uv square is at (0, −3).
    expect(close(faces[0].texture)?.slice(0, 6)).toEqual([0, 0, 0, -3, 2, -3])
  })

  it('reads the catalog’s own turn and scale first where WebGPU draws one (userData), then the map’s matrix', () => {
    const map = new Texture()
    const material = new MeshStandardMaterial({ map })
    Object.assign(material.userData, { [CATALOG_SHOWN]: true, [UV_KEYS.sx]: 0.5, [UV_KEYS.sy]: 0.25, [UV_KEYS.cos]: 1, [UV_KEYS.sin]: 0 })
    const { faces } = sceneFaces(picked(new Mesh(square(), material)), [])
    expect(close(faces[0].texture)?.slice(0, 6)).toEqual([0, 0, 0.5, 0, 0.5, 0.25])
  })

  it('marks glass and other see-through paint, which hides nothing behind it (v43 J3), and an opaque paint not', () => {
    const clear = new MeshStandardMaterial({ transparent: true, opacity: 0.35 })
    const solid = new MeshStandardMaterial({ transparent: true, opacity: 1 })
    const scene = new Group()
    scene.add(picked(new Mesh(square(), clear), 'g'), picked(new Mesh(square(), solid), 's'))
    const { faces } = sceneFaces(scene, [])
    expect(Object.fromEntries(faces.map((f) => [f.key, f.seeThrough]))).toEqual({ 'wall:g': true, 'wall:s': false })
  })

  it('reads a stand-in (flat in the texture’s mean colour) and a plain paint as unpatterned, and counts what it read', () => {
    const standIn = new Texture()
    const plain = new MeshStandardMaterial({ color: 0xffffff })
    const flat = new MeshStandardMaterial({ map: standIn })
    flat.userData[CATALOG_SHOWN] = true
    const scene = new Group()
    scene.add(picked(new Mesh(square(), plain), 'a'), picked(new Mesh(square(), flat), 'b'))
    const { faces, read } = sceneFaces(scene, [standIn])
    expect(faces.map((f) => [f.key, f.texture])).toEqual([
      ['wall:a', null],
      ['wall:b', null],
    ])
    expect(read).toEqual({ faces: 2, textured: 0, standIns: 1, parts: { wall: 2 } })
  })

  it('takes each group’s own material where a mesh draws several', () => {
    const geometry = square()
    geometry.addGroup(0, 3, 0)
    geometry.addGroup(3, 3, 1)
    const map = new Texture()
    const mesh = new Mesh(geometry, [new MeshStandardMaterial({ color: 0xff0000 }), new MeshStandardMaterial({ color: 0x00ff00, map })])
    const { faces } = sceneFaces(picked(mesh), [])
    expect(faces.map((f) => [f.paint.slice(0, 6), f.triangles.length, f.texture?.length ?? null])).toEqual([
      ['ff0000', 9, null],
      ['00ff00', 9, 6],
    ])
  })

  it('places an instanced mesh’s faces once per instance, in world coordinates', async () => {
    const { InstancedMesh, Matrix4 } = await import('three')
    const mesh = new InstancedMesh(square(), new MeshStandardMaterial(), 2)
    mesh.setMatrixAt(0, new Matrix4().makeTranslation(0, 0, 0))
    mesh.setMatrixAt(1, new Matrix4().makeTranslation(5, 0, 0))
    const { faces } = sceneFaces(picked(mesh), [])
    expect(faces[0].triangles.length).toBe(36)
    expect(faces[0].triangles[18]).toBe(5)
  })
})
