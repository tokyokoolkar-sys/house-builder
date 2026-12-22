// A repeat's copies of a join (SPEC v16 rule 17 with a repeat): the members of the repeat that share a join are one union
// per copy step, each keyed by the copy's virtual id (repeat, step and join), so a copy never unions with the originals
// or with another step. Pure; the copies' poses are the instanced ones (RepeatLayer: step, then the member's own pose).
import { Matrix4 } from 'three'
import { carrierOf } from '../../../core/carrier'
import { virtualId } from '../../../core/virtual'
import type { FreeShape, HouseDoc, Id, Repeat, Step3 } from '../../../core/types'
import { copyCells, cellStep } from '../../repeat/caps'
import { shapePose } from '../geometry'
import { keyOf } from './joins'

export interface RepeatJoinCopy {
  /** the union's key: the copy's virtual id for this join */
  key: Id
  cell: [number, number]
  step: Step3
}

export interface RepeatJoin {
  /** the join's key (its level and id, joins.ts) */
  key: string
  /** the repeat's members of the join, two or more */
  members: FreeShape[]
  /** one per copy step, in copyCells' order (the original is not among them) */
  copies: RepeatJoinCopy[]
}

/** The joins a repeat copies with two or more of their members, solid and free, in the order the members are listed. */
export function repeatJoins(doc: HouseDoc, repeat: Repeat): RepeatJoin[] {
  const byJoin = new Map<string, FreeShape[]>()
  for (const { kind, id } of repeat.members) {
    const shape = kind === 'shape' ? doc.shapes[id] : undefined
    const key = shape && keyOf(shape)
    if (!shape || key === undefined || shape.mode !== 'solid' || carrierOf(shape)) continue
    byJoin.set(key, [...(byJoin.get(key) ?? []), shape])
  }
  const cells = copyCells(repeat)
  return [...byJoin]
    .filter(([, members]) => members.length >= 2)
    .map(([key, members]) => ({
      key,
      members,
      copies: cells.map(([i, j]) => ({ key: virtualId(repeat.id, i, j, key), cell: [i, j] as [number, number], step: cellStep(repeat, i, j) })),
    }))
}

/** A copy's members as world matrices: the step moves each member's own pose, as RepeatLayer places its instanced copies. */
export function copyPoses(doc: HouseDoc, join: RepeatJoin, copy: RepeatJoinCopy): Matrix4[] {
  const { x, y, z } = copy.step
  return join.members.map((member) => new Matrix4().makeTranslation(x, y, z).multiply(shapePose(doc, member)))
}

/**
 * What the repeats draw as unions (SPEC v16 rule 17): each copy of every join with members in a repeat, once the cut
 * library is in. `unions` are mounted for all of them (a union that failed draws nothing but stays, so it is not
 * made again and again). `unioned` holds "repeat/member" for each member whose copies the unions draw: a member whose
 * join failed, or whose copies are none, keeps its copies drawn one by one, as before.
 */
export interface CopyPlan {
  unions: { repeatId: Id; group: RepeatJoin; copy: RepeatJoinCopy }[]
  unioned: Set<string>
}

export function repeatCopyPlan(doc: HouseDoc, ready: boolean, failed: Readonly<Record<Id, true>>): CopyPlan {
  const plan: CopyPlan = { unions: [], unioned: new Set() }
  if (!ready) return plan
  for (const repeat of Object.values(doc.repeats)) {
    for (const group of repeatJoins(doc, repeat)) {
      for (const copy of group.copies) plan.unions.push({ repeatId: repeat.id, group, copy })
      if (group.copies.length === 0 || group.copies.some((copy) => failed[copy.key] === true)) continue
      for (const member of group.members) plan.unioned.add(`${repeat.id}/${member.id}`)
    }
  }
  return plan
}
