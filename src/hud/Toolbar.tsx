import { useUI } from '../core/ui'
import { measured } from '../features/bar/barLayout'
import { isStripTool, openNew, useBar } from '../features/bar/barStore'
import { toolIcons } from './icons'
import { tools } from './tools'

const row = measured('tools')

export function Toolbar() {
  const active = useUI((s) => s.tool)
  const setTool = useUI((s) => s.setTool)
  return (
    <div ref={row} className="toolbar glass" role="toolbar" aria-label="Build tools">
      {tools.map((tool) => (
        <button
          key={tool.id}
          type="button"
          className="tool-button"
          aria-label={tool.label}
          aria-pressed={tool.id === active}
          aria-keyshortcuts={tool.hotkey}
          title={`${tool.label} (${tool.hotkey})`}
          onClick={() => {
            setTool(tool.id)
            // Pressed again it brings back the strip that was closed (SPEC v55 rule 38).
            if (isStripTool(tool.id) && !useBar.getState().strip) openNew(tool.id)
          }}
        >
          {toolIcons[tool.id]}
          <span className="tool-label">{tool.label}</span>
        </button>
      ))}
    </div>
  )
}
