// v57 (SPEC v57 rule 56): a column in the hand and as it stands, for its shaders to be made before the first one shows (bar/HandsAhead).
import { useUI } from '../../core/ui'
import { WAITS } from '../../scene/group/heldLook'
import { WornBoth } from '../finishes/FinishesAhead'

export const ColumnAhead = () => <WornBoth family="trim" finish={useUI((s) => s.columnSettings.finish)} waits={WAITS} />
