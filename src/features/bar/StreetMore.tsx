// v57 (SPEC v57 rules 19 and 22): a street's button in the bar, and its More: how its neighbours are painted, its hex tiling, the wind and the
// challenge's brief.
import { useClay, useClayStore } from '../../core/clay'
import { useHouse } from '../../core/store'
import { OptionButton, OptionGroup } from '../../hud/controls'
import { showBrief } from '../sitediagram/briefStore'
import { setStreetHex, setWind, shuffleStreet, WIND_BEARINGS } from '../site/streetEdit'

export function ShuffleStreet() {
  return (
    <button type="button" className="bar-button" title="Other neighbours" onClick={() => shuffleStreet()}>
      Shuffle
    </button>
  )
}

export function StreetMore() {
  const context = useHouse((s) => s.doc.site.context)
  const clay = useClay()
  const setClay = useClayStore((s) => s.setClay)
  if (!context) return null
  return (
    <>
      <OptionGroup label="Neighbours">
        <OptionButton selected={clay === 'off'} onClick={() => setClay('off')}>
          Colour
        </OptionButton>
        <OptionButton selected={clay === 'on'} onClick={() => setClay('on')}>
          Clay
        </OptionButton>
      </OptionGroup>
      {/* v47 (SPEC v47 rule 14): the asphalt and the plain concrete, never the sidewalk */}
      <OptionGroup label="Hex tiling">
        <OptionButton selected={context.hex === false} onClick={() => setStreetHex(false)}>
          Off
        </OptionButton>
        <OptionButton selected={context.hex !== false} onClick={() => setStreetHex(true)}>
          On
        </OptionButton>
      </OptionGroup>
      <OptionGroup label="Wind from">
        {WIND_BEARINGS.map(({ bearing, label }) => (
          <OptionButton key={bearing} selected={context.wind === bearing} onClick={() => setWind(bearing)}>
            {label}
          </OptionButton>
        ))}
      </OptionGroup>
      <OptionGroup label="Challenge">
        <OptionButton selected={false} onClick={showBrief}>
          Brief
        </OptionButton>
      </OptionGroup>
    </>
  )
}
