import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { api, photoUrl } from '../api'
import { hasPhotos, useAction, useInspection } from '../state'
import type { Item, Photo, PhotoDate, PhotoFinding } from '../types'
import { photoDate } from '../words'
import { Button, ErrorNotice } from './basics'
import { Outlines } from './PhotoCheck'

const WHEN = { MOVE_IN: 'move-in', MOVE_OUT: 'move-out' }
const photosOf = (item: Item, date: PhotoDate) => (date === 'MOVE_IN' ? item.inPhotos : item.outPhotos)

/** How wide the photos of one date are for their height. Two dates that share their width in this proportion get photos of the same height. */
export const shapeOf = (item: Item, date: PhotoDate) =>
  photosOf(item, date).reduce((sum, p) => sum + p.width / p.height, 0) || 4 / 3

/** The columns for both dates. A very narrow photo still leaves room for the words under it. */
export function sharedColumns(item: Item): CSSProperties {
  const [before, after] = [shapeOf(item, 'MOVE_IN'), shapeOf(item, 'MOVE_OUT')]
  const share = Math.min(0.66, Math.max(0.34, before / (before + after)))
  return { '--both': `minmax(0,${share.toFixed(3)}fr) minmax(0,${(1 - share).toFixed(3)}fr)` } as CSSProperties
}

/**
 * Every photo is whole. In its frame it takes the full width, or the full height when it is narrower than the frame.
 * --shape is its width divided by its height.
 */
const IN_FRAME = 'w-[min(100cqw,calc(100cqh*var(--shape)))]'
const FRAME = '@container-size flex items-start'
const SIZES = {
  // Move-out entry: as wide as a phone, or on a computer as high as leaves room for everything else about the item.
  entry: {
    frame: 'lg:@container-size lg:flex lg:h-[clamp(15rem,calc(100dvh-31rem),40rem)] lg:min-w-0 lg:items-center lg:justify-center lg:overflow-hidden lg:rounded-photo lg:bg-mat lg:[flex:calc(9*var(--shape))]',
    photo: 'w-full max-lg:overflow-hidden max-lg:rounded-photo lg:w-[min(100cqw,calc(100cqh*var(--shape)))]',
  },
  // Move-in record: tiles of one size. The photo is cut to fit and opens whole.
  tile: { frame: 'min-w-0 flex-1', photo: 'size-full overflow-hidden rounded-photo' },
  // The photos take the height that is left, so a frame can be wider than its photo.
  review: { frame: `${FRAME} min-w-0 max-lg:items-center max-lg:justify-center max-lg:overflow-hidden max-lg:rounded-photo max-lg:bg-mat max-lg:flex-1 max-lg:aspect-[4/3] lg:[flex:calc(9*var(--shape))]`, photo: `${IN_FRAME} lg:overflow-hidden lg:rounded-photo` },
  report: { frame: `${FRAME} aspect-[4/3]`, photo: IN_FRAME },
}
type Size = keyof typeof SIZES

/** One photo as large as the window allows, with the item's other photos one key away. */
function Viewer({ item, first, findings, onClose }: { item: Item; first: string; findings: PhotoFinding[]; onClose: () => void }) {
  const { view } = useInspection()
  const dialog = useRef<HTMLDialogElement>(null)
  const [id, setId] = useState(first)
  const all = (['MOVE_IN', 'MOVE_OUT'] as const).flatMap((date) => photosOf(item, date).map((photo, i, { length }) => ({
    photo, name: `${date === 'MOVE_IN' ? 'Move-in' : 'Move-out'}${length > 1 ? ` ${i + 1}` : ''}`, date: photoDate(view, date),
  })))
  const at = Math.max(0, all.findIndex((p) => p.photo.id === id))
  const { photo, name, date } = all[at]
  const shape = photo.width / photo.height
  useEffect(() => dialog.current?.showModal(), [])
  return createPortal(
    <dialog
      ref={dialog}
      aria-label={`${item.name}, enlarged photo`}
      onClose={onClose}
      onClick={(e) => !(e.target as Element).closest('[data-keep]') && dialog.current?.close()}
      onKeyDown={(e) => {
        const next = all[at + (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : all.length)]
        if (next) setId(next.photo.id)
      }}
      className="m-0 h-dvh max-h-none w-screen max-w-none flex-col items-center gap-4 bg-transparent px-4 py-4 text-white backdrop:bg-[rgb(23_24_26/0.96)] open:flex lg:px-8"
    >
      <div className="flex w-full items-center gap-x-6 gap-y-2 max-sm:flex-wrap">
        <p className="min-w-0 flex-1 text-[1.15rem]"><span className="font-semibold">{item.name}</span><span className="block text-[0.95rem] text-white/75">{date}</span></p>
        {all.length > 1 && (
          <div data-keep className="flex rounded-ctl bg-white/15 p-1 max-sm:order-last max-sm:w-full">
            {all.map((p) => (
              <button
                key={p.photo.id}
                type="button"
                aria-pressed={p.photo.id === photo.id}
                onClick={() => setId(p.photo.id)}
                className="min-h-10 flex-1 rounded-[0.35rem] px-4 font-semibold whitespace-nowrap aria-pressed:bg-white aria-pressed:text-ink"
              >
                {p.name}
              </button>
            ))}
          </div>
        )}
        <div className="flex justify-end sm:flex-1">
          <button type="button" autoFocus onClick={() => dialog.current?.close()} className="inline-flex min-h-12 items-center gap-2 rounded-ctl bg-white px-4 font-semibold text-ink hover:bg-raised">
            <svg viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m3 3 10 10M13 3 3 13" /></svg>
            Close
          </button>
        </div>
      </div>
      <div className="flex min-h-0 w-full flex-1 items-center justify-center">
        <div data-keep className="relative" style={{ width: `min(100%, calc((100dvh - ${all.length > 1 ? '11rem' : '8rem'}) * ${shape}))` }}>
          <img src={photoUrl(photo.id)} width={photo.width} height={photo.height} alt={`${item.name}, ${name}`} className="block h-auto w-full rounded-photo" />
          <Outlines findings={findings.filter((f) => f.photoId === photo.id)} shape={shape} />
        </div>
      </div>
    </dialog>,
    document.body,
  )
}

/** A photo that opens large. The button is exactly as big as the photo, so the outlines sit on their places. */
function OnePhoto({ item, photo, name, size, findings = [] }: { item: Item; photo: Photo; name: string; size: Size; findings?: PhotoFinding[] }) {
  const [large, setLarge] = useState(false)
  return (
    <>
      <button
        type="button"
        title="Enlarge"
        onClick={() => setLarge(true)}
        style={{ '--shape': photo.width / photo.height } as CSSProperties}
        className={`relative block cursor-zoom-in focus-visible:-outline-offset-2 ${SIZES[size].photo}`}
      >
        <img src={photoUrl(photo.id)} width={photo.width} height={photo.height} alt={name} className={`block w-full ${size === 'tile' ? 'h-full object-cover' : 'h-auto'}`} />
        <Outlines findings={findings.filter((f) => f.photoId === photo.id)} shape={photo.width / photo.height} />
      </button>
      {large && <Viewer item={item} first={photo.id} findings={findings} onClose={() => setLarge(false)} />}
    </>
  )
}

/**
 * The photos of one date. Says nothing for an item with no photos at all.
 *
 * @param findings places to outline. The report never passes any.
 */
export function PhotoRow({ item, date, size, findings }: { item: Item; date: PhotoDate; size: Size; findings?: PhotoFinding[] }) {
  const { view } = useInspection()
  const photos = photosOf(item, date)
  if (!hasPhotos(item)) return null
  if (photos.length === 0) {
    return (
      <p className={size === 'review' ? 'flex aspect-[4/3] items-center justify-center rounded-photo border border-rule p-8 text-center text-soft max-lg:p-2.5 max-lg:text-[0.85rem] max-lg:leading-snug lg:aspect-auto lg:h-full' : 'text-soft'}>
        {date === 'MOVE_IN' ? 'No move-in photo, so the photo can’t show whether this is new.' : 'No move-out photo'}
      </p>
    )
  }
  return (
    <figure className={size === 'review' ? 'h-full' : ''}>
      <div className={{ review: 'flex h-full gap-2', entry: 'max-lg:space-y-2 lg:flex lg:gap-2', report: 'space-y-2', tile: '' }[size]}>
        {photos.map((photo, i) => (
          <div key={photo.id} className={SIZES[size].frame} style={{ '--shape': photo.width / photo.height } as CSSProperties}>
            <OnePhoto item={item} photo={photo} name={`${item.name}, ${WHEN[date]} photo ${i + 1}`} size={size} findings={findings} />
          </div>
        ))}
      </div>
      {size === 'report' && <figcaption className="mt-1.5 text-[0.88rem] text-soft">{photoDate(view, date)}</figcaption>}
    </figure>
  )
}

const ICON = 'inline-flex size-9 items-center justify-center rounded-full bg-white text-ink shadow-[0_1px_5px_rgb(0_0_0/0.3)] hover:bg-raised disabled:opacity-45'

function Icon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 24 24" className="size-[1.15rem]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>
  )
}

/** Photos with add and remove. Used wherever photos can still change. */
export function PhotoEditor({ item, date, locked, size, findings }: { item: Item; date: PhotoDate; locked: boolean; size: 'entry' | 'tile'; findings?: PhotoFinding[] }) {
  const input = useRef<HTMLInputElement>(null)
  const { run, busy, error } = useAction()
  const photos = photosOf(item, date)
  const tile = size === 'tile'

  async function add(files: FileList | null) {
    for (const file of Array.from(files ?? [])) {
      if (!(await run(() => api.addPhoto(item.id, date, file)))) break
    }
    if (input.current) input.current.value = ''
  }

  const choose = () => input.current?.click()
  const name = `Add ${WHEN[date]} photo of ${item.name}`
  return (
    <div className="space-y-2">
      {photos.length > 0 && (
        <ul className={tile ? 'group relative flex aspect-[4/3] gap-1' : 'max-lg:space-y-3 lg:flex lg:gap-2'}>
          {photos.map((photo, i) => (
            <li key={photo.id} className={`relative ${SIZES[size].frame}`} style={{ '--shape': photo.width / photo.height } as CSSProperties}>
              <OnePhoto item={item} photo={photo} name={`${item.name}, ${WHEN[date]} photo ${i + 1}`} size={size} findings={findings} />
              {!locked && (
                <button
                  type="button"
                  title="Remove"
                  disabled={busy}
                  aria-label={`Remove ${WHEN[date]} photo ${i + 1} of ${item.name}`}
                  onClick={() => window.confirm('Remove this photo? This can’t be undone.') && run(() => api.deletePhoto(photo.id))}
                  className={`absolute top-2 right-2 z-1 ${ICON} ${tile ? 'pointer-fine:opacity-0 pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:opacity-100' : ''}`}
                >
                  <Icon path="M4 7h16M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10 11v5M14 11v5" />
                </button>
              )}
            </li>
          ))}
          {tile && !locked && (
            <li className="absolute right-2 bottom-2 z-1">
              <button type="button" title="Add another photo" disabled={busy} onClick={choose} aria-label={name} className={`${ICON} pointer-fine:opacity-0 pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:opacity-100`}>
                <Icon path="M12 5v14M5 12h14" />
              </button>
            </li>
          )}
        </ul>
      )}
      {!locked && (
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png"
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-label={`Choose a ${WHEN[date]} photo of ${item.name}`}
          onChange={(e) => add(e.target.files)}
        />
      )}
      {photos.length === 0 && !locked && (
        // The place for the photo is as large as the photo will be, so nobody has to look for it.
        <button
          type="button"
          disabled={busy}
          onClick={choose}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); void add(e.dataTransfer.files) }}
          aria-label={name}
          className={`flex w-full flex-col items-center justify-center rounded-photo border-2 border-dashed border-line/70 text-center hover:border-ink hover:bg-panel disabled:opacity-45 ${tile ? 'aspect-[4/3] gap-1' : 'min-h-44 gap-2 p-6 lg:h-[clamp(15rem,calc(100dvh-31rem),40rem)]'}`}
        >
          <svg viewBox="0 0 24 24" className={tile ? 'size-7 text-soft' : 'size-9'} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 8.5A1.5 1.5 0 0 1 4.5 7H7l1.6-2.5h6.8L17 7h2.5A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" /><circle cx="12" cy="12.8" r="3.6" />
          </svg>
          <span className={tile ? 'font-semibold' : 'text-[1.15rem] font-semibold'}>{busy ? 'Saving photo…' : 'Add photo'}</span>
          {!tile && <span className="text-soft"><span className="lg:hidden">Take one now or choose a file</span><span className="hidden lg:inline">Choose a file or drop it here</span></span>}
        </button>
      )}
      {photos.length > 0 && !tile && !locked && (
        <Button kind="quiet" className="min-h-9! text-[0.95rem]" disabled={busy} onClick={choose} aria-label={name}>{busy ? 'Saving photo…' : 'Add another photo'}</Button>
      )}
      <ErrorNotice error={error} />
    </div>
  )
}
