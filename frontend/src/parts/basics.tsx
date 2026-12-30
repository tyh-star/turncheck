import type { ButtonHTMLAttributes, ReactNode } from 'react'
import type { ApiError } from '../api'
import type { FinalLabel } from '../types'
import { LABEL_WORDS, RATING_WORDS } from '../words'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'primary' | 'plain' | 'quiet' }

export function Button({ kind = 'plain', className = '', ...props }: ButtonProps) {
  const look = {
    primary: 'border-pen bg-pen text-white hover:bg-pen-dark px-4',
    plain: 'border-ink/55 bg-paper hover:bg-tint px-4',
    quiet: 'border-transparent text-pen underline underline-offset-4 decoration-pen/40 hover:decoration-pen px-1',
  }[kind]
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex min-h-11 items-center justify-center rounded-[3px] border font-semibold disabled:opacity-50 ${look} ${className}`}
    />
  )
}

/** Each label has its own words and its own border, so colour is never needed to tell them apart. */
export function LabelTag({ label, by }: { label: FinalLabel; by: 'ai' | 'person' }) {
  const border = {
    NORMAL_WEAR: 'border-dotted border-2',
    DAMAGE: 'border-solid border-2',
    MAINTENANCE: 'border-double border-4 !py-0',
    NO_NEW_ISSUE: 'border-solid border',
  }[label]
  const ink = by === 'person' ? 'text-pen border-pen' : 'text-ink border-soft'
  return (
    <span className={`inline-block rounded-[2px] bg-paper px-2 py-0.5 font-semibold whitespace-nowrap ${border} ${ink}`}>
      {LABEL_WORDS[label]}
    </span>
  )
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
  const look = { info: 'border-soft', error: 'border-alarm', done: 'border-pen' }[tone]
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`border-l-4 bg-tint px-4 py-3 ${look}`}>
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

export function Sheet({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <main
      className={`mx-auto max-w-[1180px] bg-paper px-5 py-8 shadow-[0_1px_3px_rgb(27_35_48/0.18)] sm:px-10 print:max-w-none print:p-0 print:shadow-none ${className}`}
    >
      {children}
    </main>
  )
}

export function PageTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-3 border-b-2 border-ink pb-3">
      <h1 className="font-serif text-[1.9rem] leading-tight font-semibold">{children}</h1>
      {aside}
    </div>
  )
}
