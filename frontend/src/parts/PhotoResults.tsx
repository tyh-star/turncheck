import { useEffect, useState, type ReactNode } from 'react'
import { api, type ApiError } from '../api'
import { count } from '../words'
import { ErrorNotice, Notice } from './basics'

type Fields = Record<string, unknown>
const at = (value: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((v, key) => (typeof v === 'object' && v !== null ? (v as Fields)[key] : undefined), value)

/** Loads a result file each time the page is opened. */
function useFile<T>(load: () => Promise<T>) {
  const [file, setFile] = useState<T | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  useEffect(() => {
    let current = true
    load().then((f) => current && setFile(f), (e) => current && setError(e))
    return () => { current = false }
  }, [load])
  return { file, error }
}

/** How well the photo check did on photos that a person had marked first. Every number comes from the result file. */
export function PhotoResults({ heading }: { heading: ReactNode }) {
  const { file, error } = useFile(api.photoResults)
  return (
    <section>
      {heading}
      <div className="mt-3 space-y-4">
        <ErrorNotice error={error} />
        {!file && !error && <p role="status">Loading the results…</p>}
        {file && <Marked results={file.results} />}
        <Pairs />
      </div>
    </section>
  )
}

const NUMBERS = {
  photos: 'photos', marked: 'all.counts.spots.total', found: 'all.counts.spots.count', pointed: 'all.counts.findings.total',
  matched: 'all.counts.findings.count', empty: 'all.counts.empty.total', quiet: 'all.counts.empty.count',
}

function Marked({ results }: { results: unknown }) {
  if (!results) return <p>There is no result to show. The file evals/photos/photo-results.json doesn’t exist.</p>
  const missing = Object.values(NUMBERS).filter((path) => typeof at(results, path) !== 'number')
  if (missing.length > 0) {
    return (
      <Notice tone="error">
        <p className="font-semibold">evals/photos/photo-results.json is not in the form the scorer writes, so nothing is shown.</p>
        <ul className="mt-1 list-disc pl-5">{missing.map((path) => <li key={path}>“{path}” must be a number.</li>)}</ul>
      </Notice>
    )
  }
  const n = Object.fromEntries(Object.entries(NUMBERS).map(([name, path]) => [name, at(results, path)])) as Record<keyof typeof NUMBERS, number>
  const unmatched = n.pointed - n.matched
  const rows: [string, string][] = [
    ['Marked places it found', `${n.found} of ${n.marked}`],
    ['Places it pointed to that matched a mark', `${n.matched} of ${n.pointed}`],
    ['Places it pointed to that matched no mark', `${unmatched} of ${n.pointed}`],
    ['Photos with nothing marked where it stayed quiet', `${n.quiet} of ${n.empty}`],
  ]
  return (
    <>
      <div className="max-w-[80ch] space-y-1">
        <p>On {n.photos} photos that a person had marked first, it found {n.found} of {n.marked} marked places.</p>
        <p>It pointed to {n.pointed} places. {n.matched} of them matched a mark and {unmatched} did not.</p>
        <p>
          On the {n.empty} photos with nothing marked, it{' '}
          {n.quiet === 0 ? 'still pointed to something every time' : `pointed to nothing on ${n.quiet} and to something on ${n.empty - n.quiet}`}.
        </p>
      </div>
      <table className="border-collapse border-t-2 border-ink text-left">
        <tbody>
          {rows.map(([name, value]) => (
            <tr key={name} className="border-b border-rule last:border-b-2 last:border-ink">
              <th scope="row" className="py-2 pr-6 font-normal">{name}</th>
              <td className="py-2 text-right whitespace-nowrap tabular-nums">{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="max-w-[80ch]">
        <strong>What that means:</strong> it misses little and points to too much. So it only says where to look, and a person decides.
      </p>
      <p className="max-w-[80ch]">
        <strong>Limits:</strong> one person made the marks, all {n.photos} photos are from one apartment, and they are single
        photos, so this does not measure how well it compares two dates.
      </p>
    </>
  )
}

/** Whether it can tell the same spot from two different places. */
function Pairs() {
  const { file, error } = useFile(api.photoPairs)
  if (error) return <ErrorNotice error={error} />
  if (!file || (!file.results && !file.truth)) return null
  const items = at(file.results, 'items')
  /** How many of these pairs the check called the same spot. Null unless there is a result for every one of them. */
  const called = (pairs: unknown): { pairs: number; same: number } | null => {
    if (!Array.isArray(pairs) || pairs.length === 0 || !Array.isArray(items)) return null
    const found = pairs.map((n) => items.find((i) => at(i, 'item') === n))
    if (!found.every((i) => at(i, 'status') === 'ok')) return null
    return { pairs: pairs.length, same: found.filter((i) => at(i, 'view') === 'same_spot').length }
  }
  const different = called(at(file.truth, 'different_places'))
  const same = called(at(file.samePlace, 'same_place'))
  if (!different || !same) {
    return (
      <Notice tone="error">
        <p>The files in evals/photo-pairs don’t hold a result for every pair, so nothing is shown.</p>
      </Notice>
    )
  }
  return (
    <div className="max-w-[80ch] space-y-1">
      <p>
        In {count(different.pairs, 'demo pair')}, the two photos show different places. The check called {different.same} of them the same spot.
      </p>
      <p>
        In {count(same.pairs, 'other pair')}, both photos show the same place, though some show different parts of it. The check
        called {same.same} of them the same spot, so it often can’t match two photos that belong together.
      </p>
      <p>This is a small test, and the lists of pairs come from the sources of the photos.</p>
    </div>
  )
}
