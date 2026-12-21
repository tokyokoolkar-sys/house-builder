// The number fields of a roof: the selected roof's card and the roof tool's card show the same ones.
import { OptionGroup, NumberField } from '../../hud/controls'
import type { RoofStyle } from '../../core/types'
import { fieldsFor, type FieldKey } from './fields'

export type RoofValues = Record<FieldKey, number>

interface RoofFieldsProps {
  style: RoofStyle
  values: RoofValues
  /** which edge the Overhang is of, when the roof has several: "Overhang · edge 2" */
  edge?: number
  /** a new value, already rounded and in range */
  onChange: (key: FieldKey, value: number) => void
  /** v48: fields not shown (a canopy's overhang and height are its wall's, SPEC v48 rule 5) */
  omit?: readonly FieldKey[]
}

export function RoofFields({ style, values, edge, onChange, omit = [] }: RoofFieldsProps) {
  return (
    <>
      {fieldsFor(style).filter(({ key }) => !omit.includes(key)).map(({ key, label, rule, format }) => (
        <OptionGroup key={key} label={key === 'overhang' && edge !== undefined ? `${label} · edge ${edge + 1}` : label}>
          <NumberField label={label} value={values[key]} rule={rule} format={format} onCommit={(value) => onChange(key, value)} />
        </OptionGroup>
      ))}
    </>
  )
}
