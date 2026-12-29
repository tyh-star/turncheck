import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, ApiError } from './api'
import { Button, ErrorNotice, Sheet } from './parts/basics'
import { CheckLog } from './pages/CheckLog'
import { Evaluation } from './pages/Evaluation'
import { MoveIn } from './pages/MoveIn'
import { MoveOut } from './pages/MoveOut'
import { Report } from './pages/Report'
import { Review } from './pages/Review'
import { InspectionContext, useRoute } from './state'
import type { Inspection } from './types'

const STEPS = [
  { path: 'move-in', name: 'Move-in', more: ' record' },
  { path: 'move-out', name: 'Move-out', more: ' entry' },
  { path: 'review', name: 'Review', more: '' },
  { path: 'report', name: 'Report', more: '' },
]

const ABOUT_AI = [
  { path: 'check-log', name: 'AI check log', needsRecord: true },
  { path: 'evaluation', name: 'Evaluation', needsRecord: false },
]

export default function App() {
  const [view, setView] = useState<Inspection | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [page = '', ...rest] = useRoute()
  const current = page || 'move-in'

  const load = useCallback(async () => {
    try {
      setView(await api.load())
      setError(null)
    } catch (e) {
      setError(e as ApiError)
    }
  }, [])

  // Another phone or tab may have saved something, so every page starts from what is saved now.
  const [loadedFor, setLoadedFor] = useState('')
  useEffect(() => {
    let open = true
    void load().then(() => open && setLoadedFor(current))
    return () => { open = false }
  }, [load, current])
  useEffect(() => {
    const comeBack = () => void (document.visibilityState === 'visible' && load())
    document.addEventListener('visibilitychange', comeBack)
    window.addEventListener('focus', comeBack)
    return () => {
      document.removeEventListener('visibilitychange', comeBack)
      window.removeEventListener('focus', comeBack)
    }
  }, [load])

  // While the AI is working, keep the screen up to date.
  const running = !!view && (view.ai.running || view.photoChecks.running)
  useEffect(() => {
    if (!running) return
    const timer = setInterval(load, 900)
    return () => clearInterval(timer)
  }, [running, load])

  const state = useMemo(() => (view ? { view, setView } : null), [view])

  if (!state) {
    return (
      <Sheet className="mt-6">
        {error ? (
          <div className="space-y-4">
            <ErrorNotice error={error} />
            <Button kind="primary" onClick={load}>Try again</Button>
          </div>
        ) : (
          <p role="status">Loading the inspection…</p>
        )}
      </Sheet>
    )
  }

  const loaded = state.view.loaded
  const outdated = (current === 'review' || current === 'report') && loadedFor !== current
  return (
    <InspectionContext value={state}>
      <header className="bg-ink text-white print:hidden">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center gap-x-8 px-5 sm:px-10">
          <a href="#/move-in" className="py-2.5 font-serif text-xl font-semibold">TurnCheck</a>
          {loaded && (
            <nav aria-label="Steps" className="-mx-2 flex max-w-full overflow-x-auto">
              {STEPS.map((step) => (
                <a
                  key={step.path}
                  href={`#/${step.path}`}
                  aria-current={current === step.path ? 'page' : undefined}
                  className="min-h-11 border-b-4 border-transparent px-2 pt-2.5 whitespace-nowrap text-white/80 hover:text-white aria-[current]:border-marker aria-[current]:font-semibold aria-[current]:text-white sm:px-3"
                >
                  {step.name}<span className="hidden sm:inline">{step.more}</span>
                </a>
              ))}
            </nav>
          )}
          <nav aria-label="About the AI" className="ml-auto hidden gap-6 lg:flex">
            {ABOUT_AI.filter((page) => loaded || !page.needsRecord).map((page) => (
              <a
                key={page.path}
                href={`#/${page.path}`}
                aria-current={current === page.path ? 'page' : undefined}
                className="min-h-11 border-b-4 border-transparent pt-2.5 text-white/80 hover:text-white aria-[current]:border-marker aria-[current]:text-white"
              >
                {page.name}
              </a>
            ))}
          </nav>
        </div>
      </header>
      {error && (
        <div className="mx-auto max-w-[1180px] px-5 pt-4 print:hidden"><ErrorNotice error={error} /></div>
      )}
      <div className="pb-16 sm:pt-6 print:p-0">
        {outdated ? <Sheet><p role="status">Loading the inspection…</p></Sheet>
          : current === 'evaluation' ? <Evaluation />
          : !loaded || current === 'move-in' ? <MoveIn />
          : current === 'move-out' ? <MoveOut room={rest[0]} />
          : current === 'review' ? <Review />
          : current === 'report' ? <Report />
          : current === 'check-log' ? <CheckLog />
          : <Sheet><p>This page doesn’t exist. <a className="text-pen underline" href="#/move-in">Go to the move-in record</a>.</p></Sheet>}
      </div>
    </InspectionContext>
  )
}
