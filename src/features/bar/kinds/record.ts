// v57 (SPEC v57 rules 8 to 12 and 19 to 25): what the bar, the strip, More and the row must know of one kind of thing. A new kind is a file that
// says this and a line in the list (index.ts); nothing else of the bar names a kind.
import type { FC, ReactNode } from 'react'
import type { Object3D } from 'three'
import type { ToolKey } from '../../../core/toolKeys'
import type { Look } from '../../../core/look'
import type { HouseDoc, Id, SelectionKind, ToolId } from '../../../core/types'
import type { FinishPart } from '../../../core/finishEdit'
import type { Point3 } from '../../../scene/arrowMath'
import type { Picture, Pictures } from '../pictures'
import type { PartId } from './row'

/**
 * A dormer and a side of the street have a bar without ever being a Selection: each is held in a place of its own (HeldRecord).
 * 'several': things of more than one kind, or of one that has no bar of its own yet.
 */
export type ThingKind = SelectionKind | 'dormer' | 'street' | 'several'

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
  /** for one that has it on both sides (a wall): `part` is that of the side one sees, and its picker has the two */
  sides?: readonly [ColourSide, ColourSide]
}

/** v57 (SPEC v57 rule 19): one of the two; it is called the same whatever side of it one stands on, where the thing has an outside. */
export interface ColourSide {
  label: string
  part: FinishPart
  seen: boolean
}

/** A panel wide enough for a pattern and its rules, at the right (SPEC v57 rule 21), for one thing alone. `what` is the kind's own name for what it is open on. */
export interface WideRecord {
  title: (doc: HouseDoc, id: Id, what: string, seen: string | undefined) => string
  Body: FC<{ id: Id; what: string }>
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

/**
 * Where a thing that is no Selection is held (SPEC v57 rules 18 and 22). Its bar goes before that of what is selected, which stays
 * selected. It takes hold after it has selected what it belongs to, for whatever is selected anew lets it go.
 */
export interface HeldRecord {
  /** the one held now, by a name of the kind's own making that tells it from every other in the house; null for none, and once the house has it no more */
  now: () => Id | null
  subscribe: (heard: () => void) => () => void
  /** asked by Esc, and when something is selected, a part is taken, View mode begins, another house is loaded or another is held */
  letGo: () => void
  /** what Delete does, the key too; left out: nothing, not even to what is selected */
  remove?: () => void
}

/** The button is Edit mode by another name: Tab does the same. */
export interface EditRecord {
  name: 'Points' | 'Tilt'
  /** what one can do then */
  title: string
  /** why Edit mode shows nothing of this one */
  never?: (doc: HouseDoc, id: Id) => string | null
}

/** A kind of thing that has a bar. */
export interface ThingRecord {
  kind: ThingKind
  nouns: (doc: HouseDoc, ids: readonly Id[]) => Nouns
  /** for a kind that is never selected; of the six icons its bar has Delete alone, and its `outline` says where it is */
  held?: HeldRecord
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
  /** `side`: what `sideOf` said of it last; undefined until the first frame has asked */
  colours?: (doc: HouseDoc, id: Id, side?: string) => Colour[]
  /**
   * Which side of it one sees from there, for one whose colours go by that (a wall): asked every frame, so no more than a sum. `last` is
   * what it said before: near the line between two sides that has to stay, or a camera that trembles would draw the bar over and over.
   */
  sideOf?: (doc: HouseDoc, id: Id, eye: Point3, last: string | undefined) => string
  /** what else stands in its bar, and the names of the lists that opens */
  Also?: FC<Which>
  menus?: readonly string[]
  /** what Edit mode shows of one alone (SPEC v57 rule 17), for a kind that has that: a button for it, lit while it shows */
  edit?: EditRecord
  /** what is wrong with it, under the bar; nothing most of the time */
  problem?: (doc: HouseDoc, id: Id) => string | null
  /** what More has of it, over what it has of everything */
  More?: FC<Which>
  wide?: WideRecord
  /** false: it can never be turned by itself, and has no buttons for it */
  turns?: false
  /** For one that other things make (a room, by its walls): of the six icons its bar has Delete alone, which takes away what was set on it, as the key does. */
  deletes?: { says: string; any: (doc: HouseDoc, id: Id) => boolean; run: (ids: readonly Id[]) => void }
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
  /** the tool it is taken with, for one whose things other tools draw: that of its last picture; left out, the row's */
  tool?: () => ToolId
  /** where two parts share a tool: whether what that has now is this one's */
  holds?: () => boolean
  /** its pictures under "New ..." */
  strip?: {
    /** "New ..." */
    noun: string
    /** what it is called instead, for a part that places nothing */
    title?: string
    /** how to place one, in a sentence */
    how: string
    /** a hook: that sentence, where it goes by the picture and by what there is */
    useHow?: () => string
    pictures: Pictures
    /** draws each from its own data, where they are no files */
    Drawn?: FC<{ look: string }>
    /** what it says once the hand is empty and it still stands there; left out, that a press places another */
    idle?: string
    /** what it says instead of `how` while there are none */
    none?: string
    /** a button in the head that takes the framed one away (SPEC v57 rule 8, Saved) */
    remove?: (look: string) => void
    /** a hook: the one in the hand; null for none */
    useLook: () => string | null
    /** a hook: those that cannot be placed as the house is now, and the line that says why */
    useRefused?: () => { looks: readonly string[]; says: string } | null
    /** puts it in the hand, where the part is by then; its tool too, for a part with several */
    pick: (look: string) => void
    /** the small buttons; the first is lit whenever the part is taken anew */
    choices?: readonly Choice[]
    /** whether the picture in the hand goes by them; left out: every one */
    chosenFor?: (look: string) => boolean
    /** what else is chosen before placing, in the head while the part is in the hand (SPEC v57 rule 12): its own, which it keeps itself */
    Before?: FC
    /** the names of the pickers that opens */
    menus?: readonly string[]
  }
  /**
   * Draws, in no scene, a mesh of every sort that this picture of it shows in the hand and leaves in the house, as the next click would
   * give it; the marks of the tools aside. Its shaders are made before Bounced light's (SPEC v57 rule 56), so nothing more than that.
   */
  First?: FC<{ look: string | null }>
  /** each draws some of what its other pictures show and leave: their shaders are made ahead one after the other (HandsAhead) */
  ahead?: readonly FC[]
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
