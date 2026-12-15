// v35 traced glass (design A2): the glass proxy merges every pane the glass rays see into one world-space mesh, each
// pane (and each instance of a railing's panels) with its pane index, unit id and centre.
import { BoxGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Raycaster, Vector3, type BufferAttribute } from 'three'
import { describe, expect, it } from 'vitest'
import { DEFAULT_GLASS, OPENING_PRESETS } from '../../../core/constants'
import type { Glass, GlassUnit, OpeningSpec } from '../../../core/types'
import { glassMaterial } from '../../../features/glass/glassMaterial'
import { partGeometry, partPosition } from '../../../features/openings/bentGeometry'
import { DEFAULT_SITE, openingParts, type OpeningPart } from '../../../features/openings/openingModel'
import { glassPanes, UNTRACED } from '../giSource'
import { glassSignature, mergeGlass, PANE_INDEX } from './proxy'
import { glassUnitData, onePaneUnit, ownedUnit, PANE_PASS, PANE_TRACED, unitUserData, type GlassUnitData } from './unitData'

const glass = (patch: Partial<Glass> = {}): Glass => ({ ...DEFAULT_GLASS, ...patch })
const clear = glassMaterial(glass())

function pane(unit?: GlassUnitData, material = clear, size: [number, number, number] = [1, 1, 0.01]): Mesh {
  const mesh = new Mesh(new BoxGeometry(...size), material)
  if (unit) mesh.userData = unitUserData(unit)
  return mesh
}

const paneOfVertex = (mesh: Mesh, vertex: number) => (mesh.geometry.getAttribute(PANE_INDEX) as BufferAttribute).getX(vertex)

describe('mergeGlass', () => {
  it('puts every pane in world space, its vertices tagged with its pane index, on an identity matrix', () => {
    const root = new Group()
    const a = pane(onePaneUnit('a', 0.01))
    const holder = new Group()
    holder.position.set(5, 1, -2)
    holder.rotation.y = 0.7
    const b = pane(onePaneUnit('b', 0.01))
    b.position.set(0, 2, 0.5)
    holder.add(b)
    root.add(a, holder)
    root.updateMatrixWorld(true)
    const proxy = mergeGlass(glassPanes(root))!
    expect(proxy.panes.map((p) => p.mesh)).toEqual([a, b])
    expect(proxy.mesh.matrixWorld.equals(new Matrix4())).toBe(true)
    const positions = proxy.mesh.geometry.getAttribute('position')
    const count = a.geometry.getAttribute('position').count
    expect(positions.count).toBe(2 * count)
    for (let i = 0; i < count; i++) {
      const local = new Vector3().fromBufferAttribute(b.geometry.getAttribute('position'), i)
      const world = local.applyMatrix4(b.matrixWorld)
      expect(new Vector3().fromBufferAttribute(positions, count + i).distanceTo(world)).toBeLessThan(1e-6)
      expect(paneOfVertex(proxy.mesh, i)).toBe(0)
      expect(paneOfVertex(proxy.mesh, count + i)).toBe(1)
    }
    // Normals turned with the pane: b's front (+Z) faces along its world +Z.
    const normals = proxy.mesh.geometry.getAttribute('normal')
    const front = [...Array(count).keys()].find((i) => b.geometry.getAttribute('normal').getZ(i) > 0.99)!
    const axis = new Vector3().setFromMatrixColumn(b.matrixWorld, 2).normalize()
    expect(new Vector3().fromBufferAttribute(normals, count + front).dot(axis)).toBeCloseTo(1, 6)
    expect(proxy.paneIndex.get(a.userData.glassUnit.paneKey)).toBe(0)
    expect(proxy.paneIndex.get(b.userData.glassUnit.paneKey)).toBe(1)
  })

  it("flips a mirrored pane's winding, so its triangles still face the way its normals do", () => {
    const root = new Group()
    const plain = pane(onePaneUnit('a', 0.01))
    const mirrored = pane(onePaneUnit('b', 0.01))
    mirrored.scale.set(-1, 1, 1)
    mirrored.position.x = 3
    root.add(plain, mirrored)
    root.updateMatrixWorld(true)
    const geometry = mergeGlass([plain, mirrored])!.mesh.geometry
    const index = geometry.index!
    const position = geometry.getAttribute('position')
    const normal = geometry.getAttribute('normal')
    const [p, q, r, n, ab, ac] = [0, 0, 0, 0, 0, 0].map(() => new Vector3())
    for (let t = 0; t < index.count; t += 3) {
      p.fromBufferAttribute(position, index.getX(t))
      q.fromBufferAttribute(position, index.getX(t + 1))
      r.fromBufferAttribute(position, index.getX(t + 2))
      n.fromBufferAttribute(normal, index.getX(t))
      const face = ab.subVectors(q, p).cross(ac.subVectors(r, p)).normalize()
      expect(face.dot(n)).toBeGreaterThan(0.99)
    }
  })

  it('takes traced and pass-through panes and panes without unit data, and never spacers, hidden panes or other materials', () => {
    const root = new Group()
    const traced = pane(onePaneUnit('t', 0.01))
    const ribbed = pane(onePaneUnit('r', 0.01), glassMaterial(glass({ pattern: 'ribs', size: 0.02 })))
    const bare = pane()
    const spacer = pane(undefined, clear)
    spacer.userData[UNTRACED] = true
    const hidden = pane(onePaneUnit('h', 0.01))
    hidden.visible = false
    const wall = new Mesh(new BoxGeometry(), new MeshStandardMaterial())
    root.add(traced, ribbed, bare, spacer, hidden, wall)
    root.updateMatrixWorld(true)
    const panes = glassPanes(root)
    expect(panes).toEqual([traced, ribbed, bare])
    const proxy = mergeGlass(panes)!
    expect(proxy.panes.map((p) => p.kind)).toEqual([PANE_TRACED, PANE_PASS, PANE_PASS])
    expect(proxy.panes.map((p) => p.unitId)).toEqual([1, 2, 3])
    expect(mergeGlass([])).toBeNull()
  })

  it('gives each panel of an instanced railing its own pane and unit, in instance order, so a ray leaving one meets the next', () => {
    const thickness = 0.02
    const railing = new InstancedMesh(new BoxGeometry(1, 1, thickness), clear, 3)
    for (let i = 0; i < 3; i++) railing.setMatrixAt(i, new Matrix4().makeTranslation(i * 1.05, 0.5, 0))
    railing.userData = unitUserData(onePaneUnit('railing:r1:1x1', thickness))
    const root = new Group()
    root.add(railing)
    root.position.set(2, 0, 0)
    root.updateMatrixWorld(true)
    const proxy = mergeGlass(glassPanes(root))!
    expect(proxy.panes.map((p) => p.instance)).toEqual([0, 1, 2])
    expect(new Set(proxy.panes.map((p) => p.unitId)).size).toBe(3)
    expect(proxy.paneIndex.get(railing.userData.glassUnit.paneKey)).toBe(0)
    proxy.panes.forEach((p, i) => {
      expect(p.centre.toArray()).toEqual([2 + i * 1.05, 0.5, 0].map((v) => expect.closeTo(v, 6)))
      // The drawn thickness the site passes.
      expect(p.half).toBeCloseTo(thickness / 2, 12)
    })
    // From inside panel 0, across to panel 1: the first face met beyond panel 0 is panel 1's, of another unit.
    const ray = new Raycaster(new Vector3(2.2, 0.5, 0), new Vector3(1, 0, 0))
    const hits = ray.intersectObject(proxy.mesh).filter((hit) => paneOfVertex(proxy.mesh, hit.face!.a) !== 0)
    const met = paneOfVertex(proxy.mesh, hits[0].face!.a)
    expect(met).toBe(1)
    expect(proxy.panes[met].unitId).not.toBe(proxy.panes[0].unitId)
  })

  it("puts an arched Double's two panes on the wall's glass line, each at its own z (their centres from the geometry, not the mesh origin)", () => {
    const unit: GlassUnit = { kind: 'double' }
    const spec: OpeningSpec = { ...OPENING_PRESETS.windowSmall, width: 1.2, height: 1.4, shape: 'arch' }
    const parts = openingParts(spec, false, DEFAULT_SITE, undefined, unit).filter((part) => part.material === 'glass') as OpeningPart[]
    expect(parts).toHaveLength(2)
    const opening = new Group()
    opening.position.set(3, 1.5, -1)
    opening.rotation.y = 0.5
    const material = glassMaterial(glass(), unit)
    const meshes = parts.map((part) => {
      expect(part.outline).toBeDefined()
      const mesh = new Mesh(partGeometry(part), material)
      mesh.position.set(...partPosition(part))
      mesh.userData = unitUserData(ownedUnit('o1', part.unit!))
      opening.add(mesh)
      return mesh
    })
    opening.updateMatrixWorld(true)
    const proxy = mergeGlass(meshes)!
    const axis = new Vector3(0, 0, 1).transformDirection(opening.matrixWorld)
    const origin = new Vector3().setFromMatrixPosition(opening.matrixWorld)
    const across = proxy.panes.map((p) => p.centre.clone().sub(origin).projectOnPlane(axis))
    expect(across[0].distanceTo(across[1])).toBeLessThan(1e-9)
    proxy.panes.forEach((p, i) => {
      const z = parts[i].unit!.z
      expect(z).not.toBe(0)
      expect(p.centre.clone().sub(origin).dot(axis)).toBeCloseTo(DEFAULT_SITE.frameZ + z, 9)
      // The mesh stands at the opening's centre: its origin is not the pane's centre.
      expect(new Vector3().setFromMatrixPosition(meshes[i].matrixWorld).distanceTo(p.centre)).toBeGreaterThan(Math.abs(z) / 2)
      expect(p.half).toBeCloseTo(parts[i].size[2] / 2, 9)
    })
    // One unit, two panes.
    expect(proxy.panes[0].unitId).toBe(proxy.panes[1].unitId)
  })
})

describe('glassSignature', () => {
  it("changes with a pane's tint, its unit and its placement, and not otherwise", () => {
    const a = pane(glassUnitData('w@0', 'double', -0.01, 0.024, 0.008))
    a.updateMatrixWorld()
    const before = glassSignature([a])
    expect(glassSignature([a])).toBe(before)
    a.material = glassMaterial(glass({ tint: 'grey' }))
    const tinted = glassSignature([a])
    expect(tinted).not.toBe(before)
    a.userData = unitUserData(glassUnitData('w@0', 'block', -0.01, 0.024, 0.008))
    expect(glassSignature([a])).not.toBe(tinted)
    const unit = glassSignature([a])
    a.position.x = 1
    a.updateMatrixWorld()
    expect(glassSignature([a])).not.toBe(unit)
  })
})
