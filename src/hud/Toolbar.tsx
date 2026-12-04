import { useUI } from '../core/ui'
import { toolIcons } from './icons'
import { tools } from './tools'

export function Toolbar() {
  const active = useUI((s) => s.tool)
  const setTool = useUI((s) => s.setTool)
  return (
    <div className="toolbar glass" role="toolbar" aria-label="Build tools">
      {tools.map((tool) => (
        <button
          key={tool.id}
          type="button"
          className="tool-button"
          aria-label={tool.label}
          aria-pressed={tool.id === active}
          aria-keyshortcuts={tool.hotkey}
          title={`${tool.label} (${tool.hotkey})`}
          onClick={() => setTool(tool.id)}
        >
          <kbd aria-hidden="true">{tool.hotkey}</kbd>
          {toolIcons[tool.id]}
          <span className="tool-label">{tool.label}</span>
        </button>
      ))}
    </div>
  )
}
