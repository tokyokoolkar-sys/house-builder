// v57 (letting go in time): houses changed by their cuts, painted rims and hidden parts draw what they draw when nothing was kept (leftAloneKit.tsx).
import { vi } from 'vitest'
import { CUT_STEPS, leavesAlone } from './leftAloneKit'

vi.mock('@react-three/drei', () => ({ Html: () => null, Edges: () => null, Line: () => null }))

leavesAlone(Object.keys(CUT_STEPS), 6, 40)
