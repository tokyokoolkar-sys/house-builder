import type { ReactNode } from 'react'
import type { CameraMode, CutawayMode, ToolId } from '../core/types'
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
  railing: (
    <Icon>
      <path d="M4 9h16M4 15h16M7 9v10M12 9v10M17 9v10" />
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
  // v18: a sofa seen from the front: back, seat and arms, on short legs
  furniture: (
    <Icon>
      <path d="M6 12V8h12v4M4 11h2v5h12v-5h2v6H4zM6 14h12M6 17v2M18 17v2" />
    </Icon>
  ),
  // v19: a plot seen from above, its corner pegs, and a tree on it
  site: (
    <Icon>
      <path d="M4 4h16v16H4zM4 4h.01M20 4h.01M4 20h.01M20 20h.01" />
      <path d="M12 17v-3M9 11.5a3 3 0 1 1 6 0 3 3 0 0 1-6 0z" />
    </Icon>
  ),
  // v14: a ruler laid on the slant, with its marks
  measure: (
    <Icon>
      <path d="M3 15.5 15.5 3 21 8.5 8.5 21zM7 11.5l2 2M10 8.5l1.5 1.5M13 5.5l2 2M5.5 14.5 7 16" />
    </Icon>
  ),
}

/** v14: the camera modes' switch (SPEC v14 rule 3) */
export const cameraIcons: Record<CameraMode, ReactNode> = {
  // a house with the orbit's path round it
  orbit: (
    <Icon>
      <path d="M8 16v-4l4-3 4 3v4z" />
      <path d="M3.5 13.5C3.5 9.5 7.3 6.5 12 6.5s8.5 3 8.5 7M18.5 11.5l2 2 2-2" />
    </Icon>
  ),
  // a floor plan: walls seen from above, a door's gap
  plan: (
    <Icon>
      <path d="M4 4h16v16h-7M9 20H4V4M12 4v6M12 14v6" />
    </Icon>
  ),
  // a house front and the ground line
  elevation: (
    <Icon>
      <path d="M6 19v-8l6-5 6 5v8M3 19h18M10.5 19v-4h3v4" />
    </Icon>
  ),
  // a walking figure
  walk: (
    <Icon>
      <circle cx="12.5" cy="4.5" r="1.8" />
      <path d="M12 8 10 14l-3 6M10.5 12l4.5 2.5 1.5 5.5M11.5 9l-3.5 2.5M12 8l3 2.5h2.5" />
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
/** two sheets, one behind the other: the projects */
export const projectsIcon = (
  <Icon>
    <path d="M8 4h11v13M5 7h11v13H5z" />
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
