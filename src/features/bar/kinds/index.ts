// v57: the list of kinds. A new one is a file beside this and a line here.
import type { KindFile, PartRecord, ThingRecord } from './record'
import { hole } from './hole'
import { railing } from './railing'
import type { PartId } from './row'
import { stair } from './stair'

export const KINDS: KindFile[] = [stair, railing, hole]

/** What the bar knows of a kind of thing; undefined for one that still has its card. */
export const thingRecord = (kind: string | undefined): ThingRecord | undefined => KINDS.find(({ thing }) => thing !== undefined && thing.kind === kind)?.thing

/** What the strip knows of a name of the row; undefined for one whose tool still has its card. */
export const partRecord = (id: PartId | null): PartRecord | undefined => KINDS.flatMap(({ parts = [] }) => parts).find((part) => part.id === id)
