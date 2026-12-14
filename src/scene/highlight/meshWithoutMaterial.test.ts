// The outline walks every mesh of the scene when something is hovered or selected: a mesh with no material (an empty
// list, or none at all) is no part of any object's shape, and must not stop the walk.
import { BoxGeometry, Mesh, MeshStandardMaterial, Scene, type Material } from 'three'
import { describe, expect, it } from 'vitest'
import { emptyDoc } from '../../core/doc'
import { pickData } from '../../core/pick'
import { meshesOf } from './pickMeshes'

describe('the outline over a mesh without a material', () => {
  it.each<[string, Material[] | undefined]>([
    ['an empty list', []],
    ['none', undefined],
  ])('skips a mesh whose material is %s, and still finds the selected one', (_, material) => {
    const scene = new Scene()
    const bare = new Mesh(new BoxGeometry())
    bare.material = material as unknown as Material
    const wall = new Mesh(new BoxGeometry(), new MeshStandardMaterial())
    wall.userData = pickData({ selection: { kind: 'wall', id: 'w' } })
    scene.add(bare, wall)
    expect(meshesOf(scene, emptyDoc(), [{ kind: 'wall', id: 'w' }])).toEqual([wall])
  })
})
