// The lengths written along an outline as it is drawn (SPEC v14 rule 11).
import { expect, it } from 'vitest'
import { SideLengths } from './SideLengths'

it('each side has its length at its middle, and a cursor on the point set last has none', () => {
  const [a, b, c] = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 3.5 }]
  const said = (points: { x: number; z: number }[]) => SideLengths({ points, y: 1 }).map((label) => label && [label.props.children, label.props.at])
  expect(said([a, b, c])).toEqual([['4 m', [2, 1.35, 0]], ['3.5 m', [4, 1.35, 1.75]]])
  expect(said([a, b, { x: 4.001, z: 0 }])).toEqual([['4 m', [2, 1.35, 0]], null])
  expect(said([a])).toEqual([])
})
