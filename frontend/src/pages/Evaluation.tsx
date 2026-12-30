import { useEffect, useState, type ReactNode } from 'react'
import { api, type ApiError } from '../api'
import { AiAnswer } from '../parts/AiAnswer'
import { Cell, ErrorNotice, LabelTag, Notice, PageTitle, PHONE, Sheet } from '../parts/basics'
import { NoteText } from '../parts/NoteText'
import { PhotoResults } from '../parts/PhotoResults'
import type { Label } from '../types'

/** The parts of evals/results.json that this page shows, named as evals/score.mjs writes them. */
interface Group {
  total: number
  ai: { correct: number }
  keyword_rules: { correct: number }
}
interface Case {
  id: string
  group: string
  room: string
  item: string
  move_in_note: string
  move_out_note: string
  human_label: string
  ai_prediction: string | null
  reason: string
  evidence: unknown
}
interface Rejected {
  id: string
  check: string
  raw_output: unknown
}
interface Results {
  all: {
    labels: { official: Group; ordinary: Group; hard: Group }
    unchanged: { cases: Group; official: Group }
  }
  disagreements: Case[]
  sent_to_person: Case[]
  rejected_attempts: Rejected[]
  limits: string[]
}

type Fields = Record<string, unknown>
const isObject = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v)
const at = (value: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((v, key) => (isObject(v) ? v[key] : undefined), value)

const GROUPS = ['all.labels.official', 'all.labels.ordinary', 'all.labels.hard', 'all.unchanged.cases', 'all.unchanged.official']
const CASE_TEXT = ['id', 'group', 'room', 'item', 'move_in_note', 'move_out_note', 'human_label', 'reason']

/** Says what is missing instead of showing part of a result as if it were the whole. */
function problems(file: unknown): string[] {
  const found: string[] = []
  for (const group of GROUPS) {
    for (const number of ['total', 'ai.correct', 'keyword_rules.correct']) {
      if (typeof at(file, `${group}.${number}`) !== 'number') found.push(`"${group}.${number}" must be a number.`)
    }
  }
  const list = (name: string, valid: (row: unknown) => boolean, what: string) => {
    const rows = at(file, name)
    if (!Array.isArray(rows) || !rows.every(valid)) found.push(`"${name}" must be a list ${what}.`)
  }
  const text = (keys: string[]) => (row: unknown) => isObject(row) && keys.every((k) => typeof row[k] === 'string')
  list('disagreements', text(CASE_TEXT), 'of cases with their notes, label and reason')
  list('sent_to_person', text(CASE_TEXT), 'of cases with their notes, label and reason')
  list('rejected_attempts', text(['id', 'check']), 'of rejected readings')
  list('limits', (row) => typeof row === 'string', 'of sentences')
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
      {loaded && !loaded.results && <p>No evaluation has been run. The file evals/results.json doesn’t exist.</p>}
      {wrong.length > 0 && (
        <Notice tone="error">
          <p className="font-semibold">evals/results.json is not in the form the scorer writes, so nothing is shown.</p>
          <ul className="mt-1 list-disc pl-5">{wrong.map((w) => <li key={w}>{w}</li>)}</ul>
        </Notice>
      )}
      {(error || (loaded && (!loaded.results || wrong.length > 0))) && <div className="mt-10"><PhotoResults heading={<Heading>Photo check</Heading>} /></div>}
      {loaded?.results != null && wrong.length === 0 && <Shown results={loaded.results as Results} />}
    </Sheet>
  )
}

type Line = { name: string; cases: number; ai: number; rules: number }
const line = (name: string, group: Group): Line =>
  ({ name, cases: group.total, ai: group.ai.correct, rules: group.keyword_rules.correct })
const total = (lines: Line[]): Line => ({
  name: 'Total',
  cases: lines.reduce((sum, l) => sum + l.cases, 0),
  ai: lines.reduce((sum, l) => sum + l.ai, 0),
  rules: lines.reduce((sum, l) => sum + l.rules, 0),
})

const SAME_RATING = 'Same rating: is there a new problem?'
const official = (row: Case) => row.group === 'official'

function Shown({ results }: { results: Results }) {
  const { labels, unchanged } = results.all
  const fresh = [line('Rating went down, ordinary', labels.ordinary), line('Rating went down, hard', labels.hard), line(SAME_RATING, unchanged.cases)]
  const used = [line('Rating went down', labels.official), line(SAME_RATING, unchanged.official)]
  const all = total(fresh)
  const { disagreements, sent_to_person: sent, rejected_attempts: rejected, limits } = results
  return (
    <div className="space-y-12">
      <section className="grid items-center gap-x-20 gap-y-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)]">
        <div>
          <p className="max-w-[24ch] text-[1.9rem] leading-[1.22] font-semibold tracking-[-0.012em] max-sm:text-[1.5rem]">
            On {all.cases} new cases, the AI matched the person on {all.ai}. Keyword rules matched on {all.rules}.
          </p>
          <p className="mt-4 max-w-[50ch] text-soft">One person labelled the cases before the AI had answered any of them. Then the AI answered all of them in a single run.</p>
        </div>
        <Table first={`${all.cases} new cases`} lines={[...fresh, all]} />
      </section>

      <Cases title="New cases where the AI disagreed with the person" rows={disagreements.filter((r) => !official(r))} />
      <Cases title="New cases sent to a person" rows={sent.filter((r) => !official(r))} />

      <section>
        <Heading count={rejected.length}>Readings the checks rejected</Heading>
        {rejected.length === 0 && <p className="mt-2">None.</p>}
        {rejected.map((r, n) => (
          <article key={n} className="space-y-2 border-b border-rule py-5">
            <h3 className="text-[1.2rem] font-semibold">{itemName(r.id)}</h3>
            <p>{REJECTED[r.id]?.(r.check) ?? 'This reading was not used.'}</p>
            <p className="text-soft">What the check reported: {r.check}</p>
            <AiAnswer raw={r.raw_output} />
          </article>
        ))}
      </section>

      <PhotoResults heading={<Heading>Photo check</Heading>} />

      <section className="border-t border-rule pt-8">
        <h2 className="text-[1.35rem]">Used while building the tool</h2>
        <p className="max-w-[75ch]">These official items were known while the tool was built, so they are not a blind test.</p>
        <Table first={`${total(used).cases} official items`} lines={[...used, total(used)]} />
        <div className="mt-8 space-y-8">
          <Cases title="Official items where the AI disagreed with the person" rows={disagreements.filter(official)} small />
          <Cases title="Official items sent to a person" rows={sent.filter(official)} small />
        </div>
      </section>

      <section>
        <Heading>Limits of the label test</Heading>
        <ul className="mt-3 max-w-[80ch] list-disc space-y-1 pl-5">{limits.map((l) => <li key={l}>{l}</li>)}</ul>
      </section>
    </div>
  )
}

/** What a person found when looking into each rejection. The file only holds what the check reported. */
const REJECTED: Record<string, (check: string) => string | undefined> = {
  O17: (check) => (check.startsWith('quote') ? 'The AI quoted words that are not in the notes.' : undefined),
  O8: (check) => (check.startsWith('number') ? 'Our own number check was wrong here and rejected a correct answer. We fixed the check.' : undefined),
}
const itemName = (id: string) => (/^O\d+$/.test(id) ? `Item ${id.slice(1)}, official` : id)

function Heading({ children, count: n, small }: { children: ReactNode; count?: number; small?: boolean }) {
  const size = small ? 'text-[1.1rem]' : 'text-[1.35rem]'
  const Tag = small ? 'h3' : 'h2'
  return (
    <Tag className={`border-b border-rule pb-1.5 ${size}`}>
      {children}{n !== undefined && <span className="font-normal text-soft"> ({n})</span>}
    </Tag>
  )
}

function Table({ first, lines }: { first: string; lines: Line[] }) {
  return (
    <table className={`mt-5 w-full border-collapse border-t border-rule text-left ${PHONE.table}`}>
      <thead className={PHONE.head}>
        <tr className="border-b border-rule align-bottom">
          <th scope="col" className="py-2 pr-8 font-semibold">{first}</th>
          <th scope="col" className="py-2 pr-8 font-semibold">Cases</th>
          <th scope="col" className="w-[30%] py-2 pr-8 font-semibold">AI matched the person</th>
          <th scope="col" className="w-[30%] py-2 font-semibold">Keyword rules matched the person</th>
        </tr>
      </thead>
      <tbody className={PHONE.table}>
        {lines.map((l) => (
          <tr key={l.name} className={`border-b border-rule ${PHONE.row} ${l.name === 'Total' ? 'font-semibold' : ''}`}>
            <Cell head wide className={`py-2.5 pr-8 ${l.name === 'Total' ? 'font-semibold' : 'font-normal max-sm:font-semibold'}`}>{l.name}</Cell>
            <Cell name="Cases" wide className="py-2.5 pr-8 tabular-nums">{l.cases}</Cell>
            <Cell name="AI matched the person" wide className="py-2.5 pr-8"><Share n={l.ai} of={l.cases} colour="bg-ai" /></Cell>
            <Cell name="Keyword rules matched the person" wide className="py-2.5 pr-3"><Share n={l.rules} of={l.cases} colour="bg-line" /></Cell>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** The number, and a bar that shows it as a part of all cases in the row. */
function Share({ n, of, colour }: { n: number; of: number; colour: string }) {
  return (
    <span className="flex items-center gap-3 tabular-nums max-sm:inline-flex">
      <span className="sm:min-w-[1.4em] sm:text-right">{n}</span>
      <span aria-hidden="true" className="h-3 min-w-0 flex-1 bg-rule max-sm:w-28 max-sm:flex-none"><span className={`block h-full ${colour}`} style={{ width: `${(100 * n) / Math.max(1, of)}%` }} /></span>
    </span>
  )
}

function Cases({ title, rows, small }: { title: string; rows: Case[]; small?: boolean }) {
  return (
    <section>
      <Heading count={rows.length} small={small}>{title}</Heading>
      {rows.length === 0 && <p className="mt-2">None.</p>}
      <div className={`grid gap-x-12 ${rows.length > 1 ? 'xl:grid-cols-3' : ''}`}>{rows.map((row) => <OneCase key={row.id} row={row} />)}</div>
    </section>
  )
}

function OneCase({ row }: { row: Case }) {
  const quotes = Array.isArray(row.evidence) ? row.evidence.filter((q) => typeof q === 'string') : []
  return (
    <article className="grid content-start gap-x-8 gap-y-3 border-b border-rule py-5 md:max-xl:grid-cols-2">
      <h4 className="text-[1.2rem] font-semibold md:max-xl:col-span-2">
        {row.item} <span className="font-sans text-base font-normal text-soft">{itemName(row.id)}. {row.room}</span>
      </h4>
      <div>
        <p className="text-soft">Move-in note</p>
        <NoteText text={row.move_in_note} quotes={quotes} />
      </div>
      <div>
        <p className="text-soft">Move-out note</p>
        <NoteText text={row.move_out_note} quotes={quotes} />
      </div>
      <p className="flex flex-wrap items-center gap-2 md:max-xl:col-start-1">The person’s label <Answer text={row.human_label} by="person" /></p>
      <p className="flex flex-wrap items-center gap-2">
        {row.ai_prediction ? <>The AI’s suggestion <Answer text={row.ai_prediction} by="ai" /></> : <strong>The AI made no suggestion</strong>}
      </p>
      <div className="max-w-[90ch] space-y-1 md:max-xl:col-span-2">
        <p className="text-soft">The AI’s reason</p>
        {/* When two readings differ, the file holds both in one text. Each starts on its own line here. */}
        {row.reason.split(/ (?=Reading \d: )/).map((part, n) => <p key={n}>{part}</p>)}
      </div>
    </article>
  )
}

const TAGS: Record<string, Label> = { 'normal wear': 'NORMAL_WEAR', damage: 'DAMAGE', maintenance: 'MAINTENANCE' }

function Answer({ text, by }: { text: string; by: 'ai' | 'person' }) {
  if (TAGS[text]) return <LabelTag label={TAGS[text]} by={by} />
  return <strong>{text.charAt(0).toUpperCase() + text.slice(1)}</strong>
}
