// v29 DDGI stages 1 and 2 are dev only (SPEC v29 rule 9): on with `?ddgi=1`, read once per page load as the renderer is.

/** Whether this address asks for DDGI. */
export const ddgiInUrl = (search: string): boolean => new URLSearchParams(search).get('ddgi') === '1'

let asked: boolean | null = null

/** This page load's answer, read from the address the first time it is asked. */
export function ddgiRequested(): boolean {
  asked ??= ddgiInUrl(globalThis.location?.search ?? '')
  return asked
}
