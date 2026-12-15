import { BoxGeometry, BufferGeometry, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, SphereGeometry, Texture } from 'three'
import { describe, expect, it } from 'vitest'
import { MeshBVH, SAH } from 'three-mesh-bvh'
import { DEFAULT_GLASS } from '../../core/constants'
import { glassMaterial } from '../../features/glass/glassMaterial'
import { giMeshes, giTag, glassPanes, meshKinds, meshSignature, UNTRACED } from './giSource'

const box = new BoxGeometry(1, 1, 1)
function mesh(options: { cast?: boolean; receive?: boolean; material?: MeshStandardMaterial | MeshBasicMaterial | MeshPhysicalMaterial } = {}) {
  const m = new Mesh(box, options.material ?? new MeshStandardMaterial())
  m.castShadow = options.cast ?? true
  m.receiveShadow = options.receive ?? false
  return m
}

describe('giMeshes', () => {
  it('takes visible meshes that cast a shadow', () => {
    const root = new Group()
    const wall = mesh()
    const overlay = mesh({ cast: false })
    root.add(wall, overlay)
    expect(giMeshes(root)).toEqual([wall])
  })

  it('takes meshes that only take shadows (the ground, floors, ceilings), and not those with neither', () => {
    const root = new Group()
    const site = new Group()
    site.userData.scenery = true
    const ground = mesh({ cast: false, receive: true })
    const label = mesh({ cast: false, receive: false })
    const nested = new Group()
    const band = mesh({ cast: false, receive: true })
    nested.add(band)
    site.add(ground, label, nested)
    const ceiling = mesh({ cast: false, receive: true })
    root.add(site, ceiling)
    expect(giMeshes(root)).toEqual([ground, band, ceiling])
  })

  it('skips fat lines and blended pictures (soft shadows, decals)', () => {
    const root = new Group()
    const line = mesh() as Mesh & { isLine2?: boolean }
    line.isLine2 = true
    const decal = mesh({ material: new MeshBasicMaterial({ transparent: true, map: new Texture() }) })
    const wall = mesh()
    root.add(line, decal, wall)
    expect(giMeshes(root)).toEqual([wall])
  })

  it('skips hidden subtrees, invisible and see-through materials, and glass', () => {
    const root = new Group()
    const hidden = new Group()
    hidden.visible = false
    hidden.add(mesh())
    const off = mesh()
    off.visible = false
    const invisible = mesh({ material: new MeshStandardMaterial({ visible: false }) })
    const clear = mesh({ material: new MeshBasicMaterial({ transparent: true, opacity: 0 }) })
    const faded = mesh({ material: new MeshStandardMaterial({ transparent: true, opacity: 0.35 }) })
    const glass = mesh({ material: new MeshPhysicalMaterial({ transmission: 1 }) })
    const opaque = mesh({ material: new MeshStandardMaterial({ transparent: true, opacity: 1 }) })
    root.add(hidden, off, invisible, clear, faded, glass, opaque)
    expect(giMeshes(root)).toEqual([opaque])
  })

  it('skips the sky, empty geometry, and meshes inside a mesh already taken', () => {
    const root = new Group()
    const sky = mesh() as Mesh & { isSkyMesh?: boolean }
    sky.isSkyMesh = true
    const empty = new Mesh(new BufferGeometry(), new MeshStandardMaterial())
    empty.castShadow = true
    const parent = mesh()
    parent.add(mesh())
    root.add(sky, empty, parent)
    expect(giMeshes(root)).toEqual([parent])
  })

  it('takes a mesh with several materials when one of them is solid', () => {
    const root = new Group()
    const both = new Mesh(box, [new MeshStandardMaterial({ visible: false }), new MeshStandardMaterial()])
    both.castShadow = true
    const none = new Mesh(box, [new MeshStandardMaterial({ visible: false })])
    none.castShadow = true
    root.add(both, none)
    expect(giMeshes(root)).toEqual([both])
  })
})

describe('giTag and meshKinds', () => {
  it('tags a mesh by its nearest name or the scenery mark, its geometry and its shadows', () => {
    const root = new Group()
    const site = new Group()
    site.userData.scenery = true
    const ground = mesh({ cast: false, receive: true })
    site.add(ground)
    const named = new Group()
    named.name = 'stairs'
    const step = mesh({ cast: true, receive: true })
    named.add(step)
    const wall = mesh()
    root.add(site, named, wall)
    expect(giTag(ground)).toBe('scenery BoxGeometry takes')
    expect(giTag(step)).toBe('stairs BoxGeometry casts+takes')
    expect(giTag(wall)).toBe('house BoxGeometry casts')
    expect(meshKinds([ground, step, wall, mesh()])).toEqual({
      'scenery BoxGeometry takes': 1,
      'stairs BoxGeometry casts+takes': 1,
      'house BoxGeometry casts': 2,
    })
  })
})

describe('meshSignature', () => {
  it('changes when a mesh moves, its geometry changes or the set changes, and not otherwise', () => {
    const a = mesh()
    const b = mesh()
    const before = meshSignature([a, b])
    expect(meshSignature([a, b])).toBe(before)
    a.position.x = 1
    a.updateMatrixWorld()
    const moved = meshSignature([a, b])
    expect(moved).not.toBe(before)
    b.geometry = new BoxGeometry(2, 1, 1)
    expect(meshSignature([a, b])).not.toBe(moved)
    const edited = meshSignature([a, b])
    b.geometry.attributes.position.needsUpdate = true
    expect(meshSignature([a, b])).not.toBe(edited)
    expect(meshSignature([a])).not.toBe(meshSignature([a, b]))
  })

  it('does not change when a BVH is built for the geometries (indexed, or given an index)', () => {
    const indexed = new Mesh(new SphereGeometry(1, 32, 16), new MeshStandardMaterial())
    const plain = new Mesh(new BoxGeometry(2, 1, 1).toNonIndexed(), new MeshStandardMaterial())
    plain.position.set(3, 0, 1)
    plain.updateMatrixWorld()
    const before = meshSignature([indexed, plain])
    const order = Array.from(indexed.geometry.index!.array)
    expect(plain.geometry.index).toBeNull()
    for (const mesh of [indexed, plain]) new MeshBVH(mesh.geometry, { strategy: SAH })
    // The build did reorder the index in place, and gave the other geometry one, at version 0.
    expect(Array.from(indexed.geometry.index!.array)).not.toEqual(order)
    expect(plain.geometry.index?.version).toBe(0)
    expect(meshSignature([indexed, plain])).toBe(before)
  })
})

describe('glassPanes (v35)', () => {
  it('takes every visible New glass pane once (an instanced one as one entry), never spacers, Classic glass or a pane inside one taken', () => {
    const root = new Group()
    const glass = glassMaterial(DEFAULT_GLASS)
    const pane = new Mesh(box, glass)
    const inner = new Mesh(box, glass)
    pane.add(inner)
    const panels = new InstancedMesh(box, glass, 3)
    const spacer = new Mesh(box, glass)
    spacer.userData[UNTRACED] = true
    const classic = new Mesh(box, new MeshStandardMaterial({ transparent: true, opacity: 0.35 }))
    const wall = mesh()
    root.add(pane, panels, spacer, classic, wall)
    expect(glassPanes(root)).toEqual([pane, panels])
    // The probes never see glass.
    expect(giMeshes(root)).toEqual([wall])
  })
})
