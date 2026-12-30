import { Fragment } from 'react'
import type { Item, PhotoCredit } from '../types'

type Line = { photographer: string; photographerLink: string | null; licence: string; licenceLink: string; photos: { item: number; credit: PhotoCredit }[] }

/** One line for each photographer and licence, sorted by name. Only the photos of these items are named. */
function lines(items: Item[]): Line[] {
  const found = new Map<string, Line>()
  for (const item of [...items].sort((a, b) => a.number - b.number)) {
    for (const { standIn: credit } of [...item.inPhotos, ...item.outPhotos]) {
      if (!credit) continue
      const { photographer, photographerLink, licence, licenceLink } = credit
      const key = `${photographer}\n${licence}`
      if (!found.has(key)) found.set(key, { photographer, photographerLink, licence, licenceLink, photos: [] })
      found.get(key)!.photos.push({ item: item.number, credit })
    }
  }
  const order = (a: string, b: string) => a.localeCompare(b, 'en', { sensitivity: 'base' })
  return [...found.values()].sort((a, b) => order(a.photographer, b.photographer) || order(a.licence, b.licence))
}

/** Who took the demo photos in this report. Nothing at all when there are none. */
export function Credits({ items }: { items: Item[] }) {
  const all = lines(items)
  if (all.length === 0) return null
  return (
    <footer className="border-t-2 border-ink pt-4 text-[0.88rem]">
      <h2 className="break-after-avoid font-serif text-[1.2rem] font-semibold">Photo credits</h2>
      <ul className="mt-1 gap-x-8 sm:columns-2">
        {all.map((line) => <OneLine key={line.photographer + line.licence} line={line} />)}
      </ul>
      <p className="mt-2 break-before-avoid">
        They stand in for the made-up apartment. What each pair really shows: demo/photos/SOURCES.md in the code.
      </p>
    </footer>
  )
}

function OneLine({ line }: { line: Line }) {
  // Two photos of one item by the same person get one number. It links to the first of them.
  const numbered = line.photos.filter((p, n) => line.photos.findIndex((q) => q.item === p.item) === n)
  const cropped = line.photos.filter((p) => p.credit.cropped).length
  return (
    <li className="mb-1 break-inside-avoid">
      {line.photographerLink ? <Outside to={line.photographerLink}>{line.photographer}</Outside> : line.photographer},{' '}
      <Outside to={line.licenceLink}>{line.licence}</Outside>: {numbered.length === 1 ? 'item' : 'items'}{' '}
      {numbered.map((p, n) => (
        <Fragment key={p.item}>{n > 0 && ', '}<Outside to={p.credit.source}>{p.item}</Outside></Fragment>
      ))}
      .{cropped > 0 && (cropped === line.photos.length ? ' Cropped.' : ' Some are cropped.')}
    </li>
  )
}

function Outside({ to, children }: { to: string; children: string | number }) {
  return <a className="text-pen underline" href={to} target="_blank" rel="noreferrer">{children}</a>
}

/** Said wherever demo photos are shown next to a record they don't belong to. */
export function StandInNote({ items }: { items: Item[] }) {
  if (!items.some((i) => [...i.inPhotos, ...i.outPhotos].some((p) => p.standIn))) return null
  return <p className="text-soft">The photos are stand-ins from other places. They don’t show this apartment.</p>
}
