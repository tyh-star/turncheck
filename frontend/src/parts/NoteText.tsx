import { Fragment } from 'react'

const joins = (left: string | undefined, right: string | undefined) =>
  !!left && !!right && /[\p{L}\p{N}]/u.test(left) && /[\p{L}\p{N}]/u.test(right)

/** The same rule the server uses: letter for letter, on whole words. */
function ranges(text: string, quotes: string[]): [number, number][] {
  const found: [number, number][] = []
  for (const quote of quotes) {
    if (!quote) continue
    for (let at = text.indexOf(quote); at >= 0; at = text.indexOf(quote, at + 1)) {
      const end = at + quote.length
      if (!joins(text[at - 1], text[at]) && !joins(text[end - 1], text[end])) found.push([at, end])
    }
  }
  found.sort((a, b) => a[0] - b[0])
  const merged: [number, number][] = []
  for (const range of found) {
    const last = merged[merged.length - 1]
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1])
    else merged.push([...range])
  }
  return merged
}

export const hasQuote = (text: string, quotes: string[]) => ranges(text, quotes).length > 0

/** An inspector's note, exactly as written, with the words a suggestion relied on highlighted in place. */
export function Highlighted({ text, quotes = [] }: { text: string; quotes?: string[] }) {
  const parts = ranges(text, quotes)
  if (parts.length === 0) return <>{text}</>
  let from = 0
  return (
    <>
      {parts.map(([start, end]) => {
        const before = text.slice(from, start)
        from = end
        return (
          <Fragment key={start}>
            {before}
            <mark>{text.slice(start, end)}</mark>
          </Fragment>
        )
      })}
      {text.slice(from)}
    </>
  )
}

export function NoteText({ text, quotes, empty = 'No note' }: { text: string; quotes?: string[]; empty?: string }) {
  if (!text) return <p className="text-soft">{empty}</p>
  return (
    <p className="font-serif text-[1.08rem] leading-relaxed break-words whitespace-pre-wrap">
      <Highlighted text={text} quotes={quotes} />
    </p>
  )
}
