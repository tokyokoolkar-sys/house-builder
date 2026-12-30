import { BoxGeometry, BufferGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, SphereGeometry, Texture } from 'three'
import { describe, expect, it } from 'vitest'
import { MeshBVH, SAH } from 'three-mesh-bvh'
import { DEFAULT_GLASS } from '../../core/constants'
import { TRACED_AS } from '../../core/tracedAs'
import { glassMaterial } from '../../features/glass/glassMaterial'
import { giMeshes, giTag, glassPanes, instanceContent, meshKinds, meshSignature, paneSignature, surfaceSignature, UNTRACED, type SurfaceLayers } from './giSource'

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

  it('v57: leaves out what is only being set up, which is drawn nowhere yet', () => {
    const root = new Group()
    const [coming, wall] = [mesh(), mesh()]
    coming.count = 0
    root.add(coming, wall)
    expect(giMeshes(root)).toEqual([wall])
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

describe('a plant (SPEC v52 rule 14)', () => {
  const plant = () => {
    const leaves = new SphereGeometry(1, 30, 20)
    leaves.userData[TRACED_AS] = new BoxGeometry(1, 1, 1)
    const mesh = new Mesh(leaves, new MeshStandardMaterial())
    mesh.castShadow = true
    return mesh
  }

  it('is nothing to the probes, and to the glass rays a simpler mesh in its place that is never in the scene', () => {
    const mesh = plant()
    const root = new Group().add(mesh)
    mesh.position.set(2, 0, 3)
    root.updateMatrixWorld(true)
    const plants: Mesh[] = []
    expect(giMeshes(root, plants)).toEqual([])
    expect(giMeshes(root)).toEqual([])
    const [standIn, ...others] = plants
    expect(others).toEqual([])
    expect(standIn).not.toBe(mesh)
    expect(standIn.geometry).toBe(mesh.geometry.userData[TRACED_AS])
    expect(standIn.material).toBe(mesh.material)
    expect(standIn.matrixWorld.elements).toEqual(mesh.matrixWorld.elements)
    expect(standIn.parent).toBeNull()
    expect(root.children).toEqual([mesh])
  })

  it('has the same stand-in until it changes; one already handed out never does', () => {
    const mesh = plant()
    const root = new Group().add(mesh)
    const look = () => {
      root.updateMatrixWorld(true)
      const plants: Mesh[] = []
      giMeshes(root, plants)
      return plants
    }
    const before = look()
    const signature = meshSignature(before)
    expect(look()[0]).toBe(before[0])
    mesh.position.x = 1
    expect(meshSignature(look())).not.toBe(signature)
    const old = before[0].geometry
    mesh.geometry = plant().geometry
    expect(look()[0]).not.toBe(before[0])
    expect(before[0].geometry).toBe(old)
    mesh.visible = false
    expect(look()).toEqual([])
  })
})

describe('meshSignature sees two signs change at once (v52)', () => {
  it('a mesh moved from (3, 2) to (-3, -2), and one mirrored while it is turned', () => {
    const mesh = new Mesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial())
    const at = (x: number, z: number, turn: number, mirror: number) => {
      mesh.position.set(x, 0, z)
      mesh.rotation.y = turn
      mesh.scale.x = mirror
      mesh.updateMatrixWorld(true)
      return meshSignature([mesh])
    }
    expect(at(-3, -2, 0, 1)).not.toBe(at(3, 2, 0, 1))
    for (const turn of [0, 30, 90, 200].map((deg) => (deg * Math.PI) / 180)) expect(at(2, 1, -turn, -1)).not.toBe(at(2, 1, turn, 1))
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

describe('meshSignature and instanced meshes (v36)', () => {
  it('changes when the copies move or are shaded in place, the count kept', () => {
    const copies = new InstancedMesh(box, new MeshStandardMaterial(), 4)
    const before = meshSignature([copies])
    expect(meshSignature([copies])).toBe(before)
    copies.setMatrixAt(2, new Matrix4().makeTranslation(0, 0.5, 0))
    copies.instanceMatrix.needsUpdate = true
    const moved = meshSignature([copies])
    expect(moved).not.toBe(before)
    // The first colour gives the mesh its colours; each change after it is a new version.
    copies.setColorAt(1, new Color(0.5, 0.5, 0.5))
    const coloured = meshSignature([copies])
    expect(coloured).not.toBe(moved)
    copies.setColorAt(1, new Color(0.2, 0.5, 0.5))
    copies.instanceColor!.needsUpdate = true
    expect(meshSignature([copies])).not.toBe(coloured)
  })

  it('is the same when the same matrices and colours are set again and marked for upload (a repeat at every commit)', () => {
    const copies = new InstancedMesh(box, new MeshStandardMaterial(), 4)
    const place = (x: number) => {
      for (let i = 0; i < 4; i++) copies.setMatrixAt(i, new Matrix4().makeTranslation(i + x, 0, 0))
      for (let i = 0; i < 4; i++) copies.setColorAt(i, new Color(i / 4, 0.5, 0.5))
      copies.instanceMatrix.needsUpdate = true
      copies.instanceColor!.needsUpdate = true
    }
    place(0)
    const before = meshSignature([copies])
    const content = instanceContent(copies)
    place(0)
    expect(meshSignature([copies])).toBe(before)
    expect(instanceContent(copies)).toBe(content)
    // The hash is kept for the version it was taken at: data changed without a new version (which three would not
    // upload either) reads as before, until it is marked.
    copies.instanceMatrix.array[12] = 9
    expect(meshSignature([copies])).toBe(before)
    copies.instanceMatrix.needsUpdate = true
    expect(meshSignature([copies])).not.toBe(before)
    expect(instanceContent(copies)).not.toBe(content)
    place(0)
    expect(meshSignature([copies])).toBe(before)
    expect(instanceContent(copies)).toBe(content)
    expect(instanceContent(mesh())).toBe('')
  })
})

describe('surfaceSignature (v36)', () => {
  const layersWith = (layer: number): SurfaceLayers => ({ layerOf: () => layer, readable: () => true })

  it('is the same while nothing a surface reads has changed, whatever the count of copies', () => {
    const a = mesh()
    const copies = new InstancedMesh(box, new MeshStandardMaterial(), 20000)
    const before = surfaceSignature([a, copies])
    copies.setMatrixAt(5, new Matrix4().makeTranslation(1, 0, 0))
    a.position.x = 3
    a.updateMatrixWorld()
    // Placement is meshSignature's: the surfaces' fingerprint does not see it.
    expect(surfaceSignature([a, copies])).toBe(before)
    expect(surfaceSignature([copies, a])).not.toBe(before)
  })

  it('changes with a colour edited in place, a material swapped, a map landing, the copies shaded and the vertex colours', () => {
    const material = new MeshStandardMaterial()
    const a = new Mesh(box.clone(), material)
    const copies = new InstancedMesh(box, new MeshStandardMaterial(), 3)
    const seen = new Set<string>()
    const take = () => {
      const signature = surfaceSignature([a, copies])
      expect(seen.has(signature)).toBe(false)
      seen.add(signature)
    }
    take()
    material.color.setRGB(0.3, 0.6, 0.9)
    take()
    material.roughness = 0.4
    take()
    const map = new Texture()
    material.map = map
    take()
    map.needsUpdate = true
    take()
    map.repeat.set(2, 2)
    take()
    copies.setColorAt(0, new Color(1, 0, 0))
    take()
    copies.setColorAt(0, new Color(0, 1, 0))
    copies.instanceColor!.needsUpdate = true
    take()
    a.geometry.setAttribute('color', a.geometry.attributes.position.clone())
    take()
    a.geometry.attributes.color.needsUpdate = true
    take()
    a.material = new MeshStandardMaterial()
    take()
  })

  it("with the glass rays' layers, changes when a map's layer lands; without them, never for that", () => {
    const material = new MeshStandardMaterial({ map: new Texture() })
    const a = new Mesh(box, material)
    expect(surfaceSignature([a], layersWith(-1))).not.toBe(surfaceSignature([a], layersWith(3)))
    expect(surfaceSignature([a], layersWith(3))).toBe(surfaceSignature([a], layersWith(3)))
    expect(surfaceSignature([a])).toBe(surfaceSignature([a]))
  })
})

describe('paneSignature (v36)', () => {
  it("changes with a pane material's colour, opacity or roughness edited in place, and with another material", () => {
    const material = new MeshPhysicalMaterial({ transparent: true, opacity: 0.3, roughness: 0.1 })
    const other = new MeshPhysicalMaterial({ transparent: true, opacity: 0.3, roughness: 0.1 })
    const seen = new Set<string>()
    const take = (materials = [material, material]) => {
      const signature = paneSignature(materials)
      expect(seen.has(signature)).toBe(false)
      seen.add(signature)
      expect(paneSignature(materials)).toBe(signature)
    }
    take()
    material.color.setRGB(0.8, 0.9, 1)
    take()
    material.opacity = 0.5
    take()
    material.roughness = 0.4
    take()
    take([material, other])
    take([material])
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
