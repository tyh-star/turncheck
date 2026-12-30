import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { ApiError } from './api'
import type { Inspection, Item } from './types'

export interface InspectionState {
  view: Inspection
  setView: (view: Inspection) => void
}

export const InspectionContext = createContext<InspectionState | null>(null)

export function useInspection(): InspectionState {
  const state = useContext(InspectionContext)
  if (!state) throw new Error('No inspection loaded')
  return state
}

/** Runs one change at a time for a control, and keeps its busy and error state. */
export function useAction() {
  const { setView } = useInspection()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)
  const run = useCallback(
    async (work: () => Promise<Inspection>): Promise<boolean> => {
      setBusy(true)
      setError(null)
      try {
        setView(await work())
        return true
      } catch (e) {
        setError(e instanceof ApiError ? e : new ApiError('Something went wrong in the page. Reload and try again.'))
        return false
      } finally {
        setBusy(false)
      }
    },
    [setView],
  )
  return { run, busy, error, clear: () => setError(null) }
}

export function useRoute(): string[] {
  const read = () => window.location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent)
  const [route, setRoute] = useState(read)
  useEffect(() => {
    const update = () => {
      setRoute(read())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  return route
}

export const allItems = (view: Inspection): Item[] => view.rooms.flatMap((room) => room.items)
export const hasPhotos = (item: Item): boolean => item.inPhotos.length + item.outPhotos.length > 0

/**
 * A button that has done its work is often gone or switched off. Then the focus goes to the target, so that nobody who
 * uses the keyboard loses it.
 */
export function useFocusAfter(target: () => HTMLElement | null, changes: unknown[]) {
  const shown = useRef(false)
  useEffect(() => {
    if (shown.current && document.activeElement === document.body) target()?.focus({ preventScroll: true })
    shown.current = true
  }, changes)
}
