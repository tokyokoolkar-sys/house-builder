// v57: the list of kinds. A new one is a file beside this and a line here.
import type { KindFile, PartRecord, ThingRecord } from './record'
import { column } from './column'
import { dormer } from './dormer'
import { floor } from './floor'
import { furniture } from './furniture'
import { garden } from './garden'
import { hole } from './hole'
import { measure } from './measure'
import { opening } from './opening'
import { paint } from './paint'
import { railing } from './railing'
import { repeat } from './repeat'
import { roof } from './roof'
import { room } from './room'
import type { PartId } from './row'
import { saved } from './saved'
import { several } from './several'
import { shape } from './shape'
import { stair } from './stair'
import { street } from './street'
import { wall } from './wall'

export const KINDS: KindFile[] = [wall, room, opening, column, stair, railing, floor, roof, furniture, garden, street, hole, dormer, shape, repeat, several, paint, saved, measure]

/** What the bar knows of a kind of thing; undefined for one that still has its card. */
export const thingRecord = (kind: string | undefined): ThingRecord | undefined => KINDS.find(({ thing }) => thing !== undefined && thing.kind === kind)?.thing

/** What the strip knows of a name of the row; undefined for one whose tool still has its card. */
export const partRecord = (id: PartId | null): PartRecord | undefined => KINDS.flatMap(({ parts = [] }) => parts).find((part) => part.id === id)
