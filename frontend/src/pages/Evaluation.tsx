import { useEffect, useState } from 'react'
import { api, type ApiError } from '../api'
import { ErrorNotice, Notice, PageTitle, Sheet } from '../parts/basics'
import { dateTime } from '../words'

type Row = Record<string, unknown>
type Counts = Record<string, number>
interface Results {
  run_date: string
  model: string
  groups: { group: string; cases?: number; ai: Counts; keyword_rules: Counts }[]
  sent_to_person: Row[]
  disagreements: Row[]
}

const isObject = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v)
const isCounts = (v: unknown): v is Counts => isObject(v) && Object.values(v).every((n) => typeof n === 'number')
const words = (key: string) => (key.charAt(0).toUpperCase() + key.slice(1)).replace(/_/g, ' ').replace(/\bai\b/i, 'AI')

/** Says what is missing instead of showing part of a result as if it were the whole. */
function problems(value: unknown): string[] {
  if (!isObject(value)) return ['The file must hold one JSON object.']
  const found: string[] = []
  for (const key of ['run_date', 'model']) if (typeof value[key] !== 'string') found.push(`"${key}" must be text.`)
  if (!Array.isArray(value.groups) || value.groups.length === 0) found.push('"groups" must be a list with at least one group.')
  else if (!value.groups.every((g) => isObject(g) && typeof g.group === 'string' && isCounts(g.ai) && isCounts(g.keyword_rules))) {
    found.push('Every entry in "groups" needs "group" as text, and "ai" and "keyword_rules" with counts.')
  }
  for (const key of ['sent_to_person', 'disagreements']) {
    const list = value[key]
    if (!Array.isArray(list) || !list.every(isObject)) found.push(`"${key}" must be a list of cases, or an empty list.`)
  }
  return found
}

export function Evaluation() {
  const [loaded, setLoaded] = useState<{ results: unknown } | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  useEffect(() => {
    let current = true
    api.evaluation().then((r) => current && setLoaded(r), (e) => current && setError(e))
    return () => { current = false }
  }, [])

  const wrong = loaded?.results ? problems(loaded.results) : []
  return (
    <Sheet>
      <PageTitle>Evaluation</PageTitle>
      <ErrorNotice error={error} />
      {!loaded && !error && <p role="status">Loading the evaluation…</p>}
      {loaded && !loaded.results && <p>No evaluation has been run.</p>}
      {wrong.length > 0 && (
        <Notice tone="error">
          <p className="font-semibold">evals/results.json is not in the expected form, so nothing is shown.</p>
          <ul className="mt-1 list-disc pl-5">{wrong.map((w) => <li key={w}>{w}</li>)}</ul>
        </Notice>
      )}
      {loaded?.results != null && wrong.length === 0 && <Shown results={loaded.results as Results} />}
    </Sheet>
  )
}

function Shown({ results }: { results: Results }) {
  const { groups } = results
  const columns = (side: 'ai' | 'keyword_rules') => [...new Set(groups.flatMap((g) => Object.keys(g[side])))]
  const ai = columns('ai')
  const rules = columns('keyword_rules')
  const withCases = groups.some((g) => typeof g.cases === 'number')
  const date = Number.isNaN(Date.parse(results.run_date)) || !results.run_date.includes('T') ? results.run_date : dateTime(results.run_date)
  const cell = 'py-1.5 pr-4 text-right tabular-nums'
  const start = 'border-l border-rule pl-4'
  return (
    <div className="space-y-10">
      <p className="text-[1.1rem]">Run on {date} with {results.model}.</p>

      <section>
        <h2 className="font-serif text-[1.5rem] font-semibold">Results by group</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="border-collapse text-left">
            <thead>
              <tr className="border-t-2 border-ink">
                <td colSpan={withCases ? 2 : 1} />
                <th scope="colgroup" colSpan={ai.length} className={`pt-2 font-semibold ${start}`}>AI</th>
                <th scope="colgroup" colSpan={rules.length} className={`pt-2 font-semibold ${start}`}>Keyword rules</th>
              </tr>
              <tr className="border-b border-ink text-[0.95rem]">
                <th scope="col" className="py-1.5 pr-8 font-semibold">Group</th>
                {withCases && <th scope="col" className={`${cell} font-semibold`}>Cases</th>}
                {[...ai.map((c, i) => ({ c, key: 'ai' + c, first: i === 0 })), ...rules.map((c, i) => ({ c, key: 'rules' + c, first: i === 0 }))].map((h) => (
                  <th key={h.key} scope="col" className={`${cell} font-semibold ${h.first ? start : ''}`}>{words(h.c)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <tr key={g.group} className="border-b border-rule">
                  <th scope="row" className="py-1.5 pr-8 font-semibold">{g.group}</th>
                  {withCases && <td className={cell}>{g.cases ?? 'Not given'}</td>}
                  {ai.map((c, i) => <td key={'ai' + c} className={`${cell} ${i === 0 ? start : ''}`}>{g.ai[c] ?? 'Not given'}</td>)}
                  {rules.map((c, i) => <td key={'rules' + c} className={`${cell} ${i === 0 ? start : ''}`}>{g.keyword_rules[c] ?? 'Not given'}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <Cases title="Sent to a person" none="No case was sent to a person." rows={results.sent_to_person} />
      <Cases title="Disagreements" none="There were no disagreements." rows={results.disagreements} />
    </div>
  )
}

/** Every field the scorer wrote, in its order. Nothing is shortened. */
function Cases({ title, none, rows }: { title: string; none: string; rows: Row[] }) {
  return (
    <section>
      <h2 className="font-serif text-[1.5rem] font-semibold">{title} <span className="font-normal text-soft">({rows.length})</span></h2>
      {rows.length === 0 && <p className="mt-2">{none}</p>}
      <div className={rows.length > 0 ? 'mt-3 border-t-2 border-ink' : ''}>
        {rows.map((row, n) => (
          <dl key={n} className="grid gap-x-6 gap-y-1 border-b border-rule py-4 sm:grid-cols-[200px_1fr]">
            {Object.entries(row).map(([key, value]) => (
              <div key={key} className="contents">
                <dt className="text-soft">{words(key)}</dt>
                <dd className="mb-1 whitespace-pre-wrap [overflow-wrap:anywhere] sm:mb-0">{shown(value)}</dd>
              </div>
            ))}
          </dl>
        ))}
      </div>
    </section>
  )
}

function shown(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'None'
  if (Array.isArray(value)) return value.length === 0 ? 'None' : value.map(shown).join('\n')
  if (isObject(value)) return JSON.stringify(value, null, 2)
  return String(value)
}
