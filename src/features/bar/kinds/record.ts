// v57 (SPEC v57 rules 8 to 12 and 19 to 25): what the bar, the strip, More and the row must know of one kind of thing. A new kind is a file that
// says this and a line in the list (index.ts); nothing else of the bar names a kind.
import type { FC, ReactNode } from 'react'
import type { Object3D } from 'three'
import type { ToolKey } from '../../../core/toolKeys'
import type { Look } from '../../../core/look'
import type { HouseDoc, Id, SelectionKind, ToolId } from '../../../core/types'
import type { FinishPart } from '../../../core/finishEdit'
import type { Picture } from '../pictures'
import type { PartId } from './row'

/** A dormer and a side of the street have a bar without ever being a Selection: they are held beside it (core/ui). */
export type ThingKind = SelectionKind | 'dormer' | 'street'

/** Which of the kind: `id` alone, or all of `ids`, several selected at once, whose last `id` is. */
export interface Which {
  id: Id
  ids?: readonly Id[]
}

export const everyOf = ({ id, ids }: Which): readonly Id[] => ids ?? [id]

/** What it is called, of one and of several, as inside a sentence. */
export interface Nouns {
  one: string
  many: string
}

/** One of its colours, for a round swatch. */
export interface Colour {
  /** which of its colours it is; the picker it opens goes by it, and the same one of several things is one swatch */
  menu: string
  /** what wears it */
  label: string
  part: FinishPart
}

/** What the shaders are made ahead of while its pictures are open (LooksAhead). */
export interface AheadRecord {
  /** the looks to draw, one of each sort of mesh */
  looks: readonly string[]
  /** it, drawn as a pick would draw it; null where there is nothing to draw */
  draw: (doc: HouseDoc, id: Id, look: string) => ReactNode
  /** one of the looks whose meshes can only be made once what they wear is drawn, which takes a while */
  late?: (doc: HouseDoc, id: Id) => LateLook | null
}

export interface LateLook {
  look: string
  /** draws what it wears, says when that is done, and gives what stops it */
  begin: (newOrClassic: Look, done: () => void) => () => void
  /** a mesh of each sort it is drawn as, from then on */
  sorts: (newOrClassic: Look) => Object3D
}

/** A kind of thing that can be selected. */
export interface ThingRecord {
  kind: ThingKind
  nouns: (doc: HouseDoc, ids: readonly Id[]) => Nouns
  /** the pictures under "Change this ...", those of one group beside each other; none: it has no small picture */
  pictures?: {
    all: (doc: HouseDoc, id: Id) => readonly Picture<string>[]
    /** which of them it is; null for one the house has no record of (a copy in a repeat) */
    of: (doc: HouseDoc, id: Id) => string | null
    /** gives them this look: one commit, and a toast for those that cannot have it */
    pick: (ids: readonly Id[], look: string) => void
    /** why no picture at all can change it, for one that is as another part makes it */
    bound?: (doc: HouseDoc, id: Id) => string | null
    /** those it cannot take where it stands, and the line that says why; asked by the open strip alone, for it may cost */
    refused?: (doc: HouseDoc, id: Id) => { looks: readonly string[]; says: string } | null
    ahead?: AheadRecord
  }
  colours?: (doc: HouseDoc, id: Id) => Colour[]
  /** what else stands in its bar, and the names of the lists that opens */
  Also?: FC<Which>
  menus?: readonly string[]
  /** what is wrong with it, under the bar; nothing most of the time */
  problem?: (doc: HouseDoc, id: Id) => string | null
  /** what More has of it, over what it has of everything */
  More?: FC<Which>
  /** false: it can never be turned by itself, and has no buttons for it */
  turns?: false
  /** points of it that no mesh shows, which the bar keeps clear of too */
  outline?: (doc: HouseDoc, id: Id) => { x: number; y: number; z: number }[]
}

/** What a finger has no key for, as a button. */
export interface KeyFor {
  key: ToolKey
  label: string
  title: string
}

/** One of the small buttons in the strip's head that say how much one click takes (SPEC v57 rule 11). */
export interface Choice {
  value: string
  name: string
}

/** A part of the row (row.ts), or Measure: what its next click places. */
export interface PartRecord {
  id: PartId
  /** the kinds it places: what of them is selected right after was just placed, and its strip stays */
  places: readonly SelectionKind[]
  /** other tools that draw its things: it stays in the hand under them (SPEC v57 rule 4) */
  tools?: readonly ToolId[]
  /** makes the tool ready as the part was used last, before it is taken */
  ready?: () => void
  /** where two parts share a tool: whether what that has now is this one's */
  holds?: () => boolean
  /** its pictures under "New ..." */
  strip?: {
    /** "New ..." */
    noun: string
    /** how to place one, in a sentence */
    how: string
    pictures: readonly Picture<string>[]
    /** a hook: the one in the hand */
    useLook: () => string
    /** puts it in the hand */
    pick: (look: string) => void
    /** the small buttons; the first is lit whenever the part is taken anew */
    choices?: readonly Choice[]
  }
  /** a hook, for a part without pictures: the line in the strip's place; null while there is nothing to say (SPEC v57 rule 6) */
  useLine?: () => string | null
  /** a hook: the buttons for a finger, in the strip or beside the line; with no line to say they stand there alone */
  useKeys?: () => readonly KeyFor[]
  /** whether something is begun, which Esc then gives up before it empties the hand */
  begun?: () => boolean
}

/** What one file of the list says: a kind of thing, the parts of the row that place it, or only the one or the other. */
export interface KindFile {
  thing?: ThingRecord
  parts?: readonly PartRecord[]
}
