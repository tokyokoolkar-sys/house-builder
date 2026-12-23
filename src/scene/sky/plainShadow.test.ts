import { BoxGeometry, DoubleSide, FrontSide, BackSide, Mesh, MeshStandardMaterial, Scene, Texture, type Material } from 'three'
import { describe, expect, it } from 'vitest'
import { drawPlainly, plainCaster, wearPlain } from './plainShadow'

const box = new BoxGeometry()
const six = (change: (material: MeshStandardMaterial, i: number) => void = () => {}): Material[] =>
  Array.from({ length: 6 }, (_, i) => {
    const material = new MeshStandardMaterial({ map: new Texture() })
    change(material, i)
    return material
  })

describe('what a thing wears while its shadow is drawn', () => {
  it('one plain material in place of six, casting the side they would', () => {
    expect(plainCaster({ geometry: box, material: six() })!.shadowSide).toBe(BackSide)
    expect(plainCaster({ geometry: box, material: six((m) => (m.shadowSide = FrontSide)) })!.shadowSide).toBe(FrontSide)
    expect(plainCaster({ geometry: box, material: new MeshStandardMaterial({ side: DoubleSide }) })!.shadowSide).toBe(DoubleSide)
    expect(plainCaster({ geometry: box, material: six() })).toBe(plainCaster({ geometry: box, material: new MeshStandardMaterial() }))
  })

  it('its own, when that is what gives the shadow its shape', () => {
    const own: ((material: MeshStandardMaterial) => void)[] = [
      (m) => (m.alphaTest = 0.5),
      (m) => (m.transparent = true),
      (m) => (m.visible = false),
      (m) => (m.alphaMap = new Texture()),
      (m) => (m.side = DoubleSide),
      (m) => Object.assign(m, { positionNode: {} }),
    ]
    for (const change of own) expect(plainCaster({ geometry: box, material: six((m, i) => i === 2 && change(m)) })).toBeNull()
  })

  it('its own, when its groups leave a part of it out', () => {
    const part = box.clone()
    part.clearGroups()
    part.addGroup(0, 6, 0)
    expect(plainCaster({ geometry: part, material: six() })).toBeNull()
  })

  it('and its own again after, whatever happens in between', () => {
    const scene = new Scene()
    const [wall, glass, ghost] = [new Mesh(box, six()), new Mesh(box, new MeshStandardMaterial({ transparent: true })), new Mesh(box, six())]
    wall.castShadow = glass.castShadow = true
    scene.add(wall, glass, ghost)
    const own = [wall, glass, ghost].map((mesh) => mesh.material)
    const back = wearPlain(scene)
    expect([wall, glass, ghost].map((mesh, i) => mesh.material === own[i])).toEqual([false, true, true])
    back()
    expect([wall, glass, ghost].map((mesh) => mesh.material)).toEqual(own)

    const look = () => {}
    scene.onBeforeRender = look
    const seen: unknown[] = []
    const shadow = drawPlainly({
      renderShadow({ scene: drawn }: { scene: Scene }) {
        seen.push(wall.material === own[0], drawn.onBeforeRender === look)
        throw new Error('lost')
      },
    })
    expect(() => shadow.renderShadow({ scene })).toThrow('lost')
    expect(seen).toEqual([false, false])
    expect([wall.material === own[0], scene.onBeforeRender === look]).toEqual([true, true])
  })
})
