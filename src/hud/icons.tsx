import type { ReactNode } from 'react'
import type { CutawayMode, ToolId } from '../core/types'
import { Icon } from './Icon'

export const toolIcons: Record<ToolId, ReactNode> = {
  select: (
    <Icon>
      <path d="M6 3.5 18.5 13l-6 .8-3 5.7z" />
    </Icon>
  ),
  wall: (
    <Icon>
      <path d="M3 6h18v12H3zM3 12h18M9 6v6M15 12v6" />
    </Icon>
  ),
  room: (
    <Icon>
      <path d="M4 4h16v16H4z" />
      <path d="M4 4h.01M20 4h.01M4 20h.01M20 20h.01" strokeWidth="4.5" />
    </Icon>
  ),
  opening: (
    <Icon>
      <path d="M6 21V4h12v17M3 21h18M14.5 12.5h.01" />
    </Icon>
  ),
  floor: (
    <Icon>
      <path d="m12 5 9 7-9 7-9-7zM7.5 8.5l9 7M16.5 8.5l-9 7" />
    </Icon>
  ),
  roof: (
    <Icon>
      <path d="m3 13 9-8 9 8M6 11v8h12v-8" />
    </Icon>
  ),
  paint: (
    <Icon>
      <path d="M5 4h12v5H5zM17 6.5h2.5V12H11v3M9.5 15h3v6h-3z" />
    </Icon>
  ),
  column: (
    <Icon>
      <path d="M9 5h6v14H9zM6.5 3h11M6.5 21h11" />
    </Icon>
  ),
  stair: (
    <Icon>
      <path d="M3 20h5v-4h4v-4h4V8h5" />
    </Icon>
  ),
  shape: (
    <Icon>
      <path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5zM4 8.5l8 4.5 8-4.5M12 13v7" />
    </Icon>
  ),
}

export const cutawayIcons: Record<CutawayMode, ReactNode> = {
  up: (
    <Icon>
      <path d="M5 20V5h14v15M3 20h18" />
    </Icon>
  ),
  roofOff: (
    <Icon>
      <path d="M5 20V9M19 20V9M3 20h18" />
      <path d="M3 7 12 2.5 21 7" strokeDasharray="2 2.5" />
    </Icon>
  ),
  cutaway: (
    <Icon>
      <path d="M5 20V5l7 0v10h7v5M3 20h18" />
    </Icon>
  ),
  down: (
    <Icon>
      <path d="M5 20v-5h14v5M3 20h18" />
    </Icon>
  ),
}

export const undoIcon = (
  <Icon>
    <path d="M9 7 4 12l5 5M4 12h10a6 6 0 0 1 6 6" />
  </Icon>
)
export const redoIcon = (
  <Icon>
    <path d="m15 7 5 5-5 5M20 12H10a6 6 0 0 0-6 6" />
  </Icon>
)
/** an outline with its points: edit mode */
export const editIcon = (
  <Icon>
    <path d="M5 18.5 7.5 6 18 8.5l-1.5 10z" />
    <path d="M5 18.5h.01M7.5 6h.01M18 8.5h.01M16.5 18.5h.01" strokeWidth="4.5" />
  </Icon>
)
export const blurIcon = (
  <Icon>
    <circle cx="12" cy="12" r="4" />
    <circle cx="12" cy="12" r="9" strokeDasharray="1.5 3.2" />
  </Icon>
)
export const gridIcon = (
  <Icon>
    <path d="M4 9h16M4 15h16M9 4v16M15 4v16" />
  </Icon>
)
export const viewIcon = (
  <Icon>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="3" />
  </Icon>
)
export const exportIcon = (
  <Icon>
    <path d="M12 15V4M8 8l4-4 4 4M5 14v6h14v-6" />
  </Icon>
)
export const importIcon = (
  <Icon>
    <path d="M12 4v11M8 11l4 4 4-4M5 14v6h14v-6" />
  </Icon>
)
export const bulldozeIcon = (
  <Icon>
    <path d="M3 15h10V8h-3l-1.5 3H3zM13 11h5M19 7v10M2 20h14" />
  </Icon>
)
