import { useMemo } from 'react'
import { useHouse } from '../../core/store'
import { computeRooms, type Room } from './rooms'

export function useRooms(): Room[] {
  const doc = useHouse((s) => s.doc)
  return useMemo(() => computeRooms(doc), [doc])
}
