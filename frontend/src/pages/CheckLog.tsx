import { useEffect, useState } from 'react'
import { api, type ApiError } from '../api'
import { ErrorNotice, PageTitle, Sheet } from '../parts/basics'
import { useInspection } from '../state'
import type { LoggedAttempt } from '../types'
import { count, dateTime } from '../words'

const RESULT = { PASSED: 'Passed every check', REJECTED: 'Rejected', CALL_FAILED: 'Request failed' }

export function CheckLog() {
  const { view } = useInspection()
  const [log, setLog] = useState<LoggedAttempt[] | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [all, setAll] = useState(false)
  const progress = `${view.ai.done} ${view.photoChecks.done}`

  useEffect(() => {
    let current = true
    api.log().then((l) => current && setLog(l), (e) => current && setError(e))
    return () => { current = false }
  }, [progress])

  const problems = log?.filter((a) => a.outcome !== 'PASSED') ?? []
  const shown = all ? (log ?? []) : problems
  return (
    <Sheet>
      <PageTitle>AI check log</PageTitle>
      <div className="max-w-[80ch] space-y-3">
        <p>
          Everything is read twice, in separate requests that don’t see each other’s answer. Every AI answer is checked
          before you see it. A rejected answer is retried once. All answers are kept here exactly as they were returned.
        </p>
        <p>
          <strong>Labels:</strong> the label must be an allowed one, every quoted phrase must appear word for word in the
          item’s own record, and the reason may not add a number or discuss who pays, cost or legal responsibility.
        </p>
        <p>
          <strong>Photo checks:</strong> every place must be inside the photo and cover no more than half of it, words quoted
          from the note must be in the note, the text may not use a label or discuss cost, who pays or who caused it, and
          nothing may be called new unless the two photos show the same spot.
        </p>
        <ErrorNotice error={error} />
        {!log && !error && <p role="status">Loading the log…</p>}
        {log && (
          <>
            <p className="font-semibold">{count(log.length, 'answer')}, {problems.length} rejected or failed.</p>
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" className="size-5 accent-pen" checked={all} onChange={(e) => setAll(e.target.checked)} />
              Also show answers that passed
            </label>
          </>
        )}
      </div>
      {log && shown.length === 0 && <p className="mt-4 border-t border-rule pt-4">{log.length === 0 ? 'The AI has not been asked anything yet.' : 'No answer has been rejected.'}</p>}
      <div className="mt-4">
        {shown.map((a) => (
          <article key={a.task + a.id} className="grid gap-x-8 gap-y-2 border-t border-rule py-5 lg:grid-cols-[320px_1fr]">
            <div>
              <h2 className="font-serif text-[1.15rem] font-semibold">{a.room}, {a.item}</h2>
              <p className={a.outcome === 'PASSED' ? '' : 'font-semibold text-alarm'}>{RESULT[a.outcome]}</p>
              <p className="text-[0.95rem] text-soft">
                {a.task === 'LABEL' ? 'Label' : 'Photo check'}. Item {a.itemNumber}, reading {a.reading}, answer {a.number}. {a.model}. {dateTime(a.createdAt)}
                {!a.current && '. Replaced by a later entry or answer.'}
              </p>
            </div>
            <div className="min-w-0 space-y-2">
              {a.failures.length > 0 && <ul className="list-disc space-y-1 pl-5">{a.failures.map((f) => <li key={f.detail}>{f.detail}</li>)}</ul>}
              {a.rawOutput && <pre className="border border-rule bg-tint p-3 text-[0.88rem] whitespace-pre-wrap [overflow-wrap:anywhere]">{a.rawOutput}</pre>}
            </div>
          </article>
        ))}
      </div>
    </Sheet>
  )
}
