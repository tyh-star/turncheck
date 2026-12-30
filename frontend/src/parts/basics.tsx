import type { ButtonHTMLAttributes, ReactNode } from 'react'
import type { ApiError } from '../api'
import type { FinalLabel } from '../types'
import { LABEL_WORDS, RATING_WORDS } from '../words'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'plain' | 'quiet' }

export function Button({ kind = 'plain', className = '', ...props }: ButtonProps) {
  const look = {
    primary: 'border-act bg-act text-onact hover:brightness-90 px-4',
    plain: 'border-edge bg-desk hover:border-ink/50 hover:bg-panel px-4',
    quiet: 'border-transparent underline decoration-line underline-offset-4 hover:decoration-ink px-1',
  }[kind]
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex min-h-11 items-center justify-center rounded-ctl border font-semibold disabled:opacity-45 ${look} ${className}`}
    />
  )
}

const TONE: Record<FinalLabel, string> = { NORMAL_WEAR: 'wear', DAMAGE: 'damage', MAINTENANCE: 'repair', NO_NEW_ISSUE: 'same' }
const OUTLINED: Record<string, string> = { wear: 'border-wear text-wear', damage: 'border-damage text-damage', repair: 'border-repair text-repair', same: 'border-same text-same' }
export const FILLED: Record<FinalLabel, string> = { NORMAL_WEAR: 'bg-wear', DAMAGE: 'bg-damage', MAINTENANCE: 'bg-repair', NO_NEW_ISSUE: 'bg-same' }

/** The words tell the labels apart, colour only helps. A dashed outline is a suggestion, a filled tag is a person's decision. */
export function LabelTag({ label, by }: { label: FinalLabel; by: 'ai' | 'person' }) {
  return (
    <span
      className={`inline-block rounded-ctl border px-2.5 py-0.5 leading-snug font-semibold whitespace-nowrap ${
        by === 'person' ? `border-transparent text-onact ${FILLED[label]}` : `border-dashed ${OUTLINED[TONE[label]]}`
      }`}
    >
      {LABEL_WORDS[label]}
    </span>
  )
}

/** Two doors side by side: then and now. */
export function Mark() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
      <rect x="2.9" y="3.4" width="8" height="17.2" rx="0.8" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <rect x="12.6" y="2.5" width="9.4" height="19" rx="0.8" className="fill-ai" />
      <circle cx="8.6" cy="12.4" r="1.1" fill="currentColor" />
      <circle cx="15" cy="12.4" r="1.1" className="fill-white" />
    </svg>
  )
}

export function UnsafeTag() {
  return <span className="ml-3 inline-block rounded-ctl bg-alarm px-2.5 py-0.5 align-[0.12em] text-[0.95rem] leading-snug font-semibold tracking-normal text-onact">Unsafe</span>
}

/** Both ratings as large tiles in their colours. Hidden from screen readers, because the ratings are written out beside the photos. */
export function Jump({ from, to }: { from: number | null; to: number | null }) {
  const tile = (rating: number | null) => (
    <span className={`inline-flex size-[1.35em] items-center justify-center rounded-[0.28em] border ${rating === null ? 'border-edge text-soft' : RATING_COLOUR[rating]}`}>{rating ?? '–'}</span>
  )
  return (
    <span aria-hidden="true" className="inline-flex items-center gap-[0.4em] text-[1.9rem] leading-none font-semibold tabular-nums short:text-[1.5rem]">
      {tile(from)}
      <svg viewBox="0 0 24 12" className="h-[0.42em] text-soft" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M1 6h21M17 1l5 5-5 5" /></svg>
      {tile(to)}
    </span>
  )
}

/** Both ratings as one figure. Hidden from screen readers, because the ratings are written out beside the photos. */
export function Change({ from, to, className = '' }: { from: number | null; to: number | null; className?: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex items-center gap-[0.35em] leading-none font-semibold tabular-nums ${className}`}>
      {from ?? '–'}
      <svg viewBox="0 0 24 12" className="h-[0.42em] text-soft" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M1 6h21M17 1l5 5-5 5" /></svg>
      <span className={to === 1 ? 'text-alarm' : ''}>{to ?? '–'}</span>
    </span>
  )
}

/** From red for unsafe to green for excellent. The number and the word say the same. */
export const RATING_COLOUR: Record<number, string> = {
  1: 'border-alarm bg-alarm text-onact',
  2: 'border-poor bg-poor text-onact',
  3: 'border-fair bg-fair text-ink',
  4: 'border-good bg-good text-onact',
  5: 'border-excellent bg-excellent text-onact',
}

export function RatingText({ rating, missing }: { rating: number | null; missing: string }) {
  if (rating === null) return <span className="font-semibold">{missing}</span>
  return (
    <span className={`font-semibold tabular-nums ${rating === 1 ? 'text-alarm' : ''}`}>
      {rating} <span className="font-normal">{RATING_WORDS[rating]}</span>
    </span>
  )
}

/** Classes for a table that becomes one short block for each row on a phone. */
export const PHONE = { table: 'max-sm:block', head: 'max-sm:hidden', row: 'max-sm:grid max-sm:grid-cols-2 max-sm:gap-x-4 max-sm:py-2.5' }

/** A table cell that says its own column name on a phone, where the heading row isn't shown. */
export function Cell({ name, head = false, wide = false, className = '', children }: { name?: string; head?: boolean; wide?: boolean; className?: string; children: ReactNode }) {
  const Tag = head ? 'th' : 'td'
  return (
    <Tag scope={head ? 'row' : undefined} className={`${className} max-sm:block max-sm:min-w-0 max-sm:p-0 max-sm:text-left ${wide ? 'max-sm:col-span-2' : ''}`}>
      {name && <span className="font-normal text-soft sm:hidden">{name}: </span>}
      {children}
    </Tag>
  )
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'error' | 'done'; children: ReactNode }) {
  const look = { info: 'border-line', error: 'border-alarm', done: 'border-repair' }[tone]
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-r-ctl border-l-3 bg-raised px-4 py-3 ${look}`}>
      {children}
    </div>
  )
}

export function ErrorNotice({ error }: { error: ApiError | null }) {
  if (!error) return null
  return (
    <Notice tone="error">
      <p className="font-semibold">{error.message}</p>
      {error.details.length > 0 && (
        <ul className="mt-1 list-disc pl-5">
          {error.details.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </Notice>
  )
}

export function Sheet({ children, paper = false }: { children: ReactNode; paper?: boolean }) {
  return (
    <main
      className={`mx-auto px-5 py-8 sm:px-10 print:max-w-none print:p-0 ${paper ? 'max-w-[70rem] bg-desk sm:px-14 sm:py-12 sm:shadow-sheet print:shadow-none' : 'max-w-[90rem] bg-desk sm:my-8 sm:rounded-sheet sm:shadow-sheet print:m-0 print:shadow-none lg:px-14 lg:py-12'}`}
    >
      {children}
    </main>
  )
}

export function PageTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-7 flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
      <h1 className="text-[2rem]">{children}</h1>
      {aside}
    </div>
  )
}
