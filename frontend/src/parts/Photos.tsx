import { useRef } from 'react'
import { api, photoUrl } from '../api'
import { hasPhotos, useAction, useInspection } from '../state'
import type { Item, Photo, PhotoDate, PhotoFinding } from '../types'
import { photoDate } from '../words'
import { Button, ErrorNotice } from './basics'
import { Outlines } from './PhotoCheck'

const WHEN = { MOVE_IN: 'move-in', MOVE_OUT: 'move-out' }
const photosOf = (item: Item, date: PhotoDate) => (date === 'MOVE_IN' ? item.inPhotos : item.outPhotos)

/**
 * A photo that opens in its own tab. It is a button and not a link, because a link in a printed report would
 * point to this computer.
 */
function OnePhoto({ photo, name, className, findings = [] }: { photo: Photo; name: string; className: string; findings?: PhotoFinding[] }) {
  return (
    <button type="button" title="Enlarge" onClick={() => window.open(photoUrl(photo.id), '_blank', 'noreferrer')} className="relative block w-fit max-w-full">
      <img src={photoUrl(photo.id)} width={photo.width} height={photo.height} alt={name} className={`${className} border border-rule`} />
      <Outlines findings={findings.filter((f) => f.photoId === photo.id)} />
    </button>
  )
}

const LARGE = 'h-auto w-[480px] max-w-full'
const SMALL = 'h-20 w-auto object-contain'

/**
 * The photos of one date, each as wide as its column. Says nothing for an item with no photos at all.
 *
 * @param findings places to outline. The report never passes any.
 */
export function PhotoRow({ item, date, findings }: { item: Item; date: PhotoDate; findings?: PhotoFinding[] }) {
  const { view } = useInspection()
  const photos = photosOf(item, date)
  if (!hasPhotos(item)) return null
  if (photos.length === 0) {
    return (
      <p className="text-soft">
        {date === 'MOVE_IN' ? 'No move-in photo, so the photo can’t show whether this is new.' : 'No move-out photo'}
      </p>
    )
  }
  return (
    <figure>
      <div className="space-y-2">
        {photos.map((photo, i) => (
          <OnePhoto key={photo.id} photo={photo} name={`${item.name}, ${WHEN[date]} photo ${i + 1}`} className={LARGE} findings={findings} />
        ))}
      </div>
      <figcaption className="mt-1 text-[0.92rem] text-soft">{photoDate(view, date)}</figcaption>
    </figure>
  )
}

/** Photos with add and remove. Used wherever photos can still change. */
export function PhotoEditor({ item, date, locked, large = false, findings }: { item: Item; date: PhotoDate; locked: boolean; large?: boolean; findings?: PhotoFinding[] }) {
  const input = useRef<HTMLInputElement>(null)
  const { run, busy, error } = useAction()
  const photos = photosOf(item, date)

  async function add(files: FileList | null) {
    for (const file of Array.from(files ?? [])) {
      if (!(await run(() => api.addPhoto(item.id, date, file)))) break
    }
    if (input.current) input.current.value = ''
  }

  return (
    <div className="space-y-2">
      {photos.length > 0 && (
        <ul className={large ? 'space-y-3' : 'flex flex-wrap gap-3'}>
          {photos.map((photo, i) => (
            <li key={photo.id}>
              <OnePhoto photo={photo} name={`${item.name}, ${WHEN[date]} photo ${i + 1}`} className={large ? LARGE : SMALL} findings={findings} />
              {!locked && (
                <Button
                  kind="quiet"
                  className="text-[0.88rem]"
                  disabled={busy}
                  aria-label={`Remove ${WHEN[date]} photo ${i + 1} of ${item.name}`}
                  onClick={() => window.confirm('Remove this photo? This can’t be undone.') && run(() => api.deletePhoto(photo.id))}
                >
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!locked && (
        <>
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
          <Button disabled={busy} onClick={() => input.current?.click()} aria-label={`Add ${WHEN[date]} photo of ${item.name}`}>
            {busy ? 'Saving photo…' : photos.length ? 'Add another photo' : 'Add photo'}
          </Button>
        </>
      )}
      <ErrorNotice error={error} />
    </div>
  )
}
