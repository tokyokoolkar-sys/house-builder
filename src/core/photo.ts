// Photo textures (SPEC v31 rule 1): Poly Haven photo maps on brick walls, oak floors and shingle roofs in the New
// look, on either renderer. A setting in this browser, under its own key and never in the house file, Off unless
// turned on.
import { create } from 'zustand'

export type Photo = 'off' | 'on'

export const PHOTO_KEY = 'house-builder:photo'

const isPhoto = (value: unknown): value is Photo => value === 'off' || value === 'on'

/**
 * The setting a page starts with: `?photo=1` in the URL turns it on and `?photo=0` off for this page load (a
 * developer's override, not kept), then the stored setting, else Off.
 */
export function startingPhoto(search: string, stored: unknown): Photo {
  const fromUrl = new URLSearchParams(search).get('photo')
  if (fromUrl === '1') return 'on'
  if (fromUrl === '0') return 'off'
  return isPhoto(stored) ? stored : 'off'
}

/**
 * This browser's stored setting, or null. Merely touching localStorage can throw (some browsers block it), so it is
 * read in a try, and a failure leaves the setting Off.
 */
function storedValue(): unknown {
  try {
    return globalThis.localStorage?.getItem(PHOTO_KEY) ?? null
  } catch {
    return null
  }
}

interface PhotoState {
  photo: Photo
  setPhoto: (photo: Photo) => void
}

export const usePhotoStore = create<PhotoState>()((set) => ({
  photo: startingPhoto(globalThis.location?.search ?? '', storedValue()),
  setPhoto: (photo) => {
    set({ photo })
    try {
      globalThis.localStorage?.setItem(PHOTO_KEY, photo)
    } catch {
      // Not kept: the setting still changes for this page.
    }
  },
}))

/** The setting now. */
export const usePhoto = (): Photo => usePhotoStore((s) => s.photo)

/** The setting now, for code outside React (the finish materials). */
export const currentPhoto = (): Photo => usePhotoStore.getState().photo
