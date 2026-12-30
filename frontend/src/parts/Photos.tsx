import { useRef, type CSSProperties } from 'react'
import { api, photoUrl } from '../api'
import { hasPhotos, useAction, useInspection } from '../state'
import type { Item, Photo, PhotoDate, PhotoFinding } from '../types'
import { photoDate } from '../words'
import { Button, ErrorNotice } from './basics'
import { Outlines } from './PhotoCheck'

const WHEN = { MOVE_IN: 'move-in', MOVE_OUT: 'move-out' }
const photosOf = (item: Item, date: PhotoDate) => (date === 'MOVE_IN' ? item.inPhotos : item.outPhotos)

/** Every photo is whole and as wide as its column, up to these sizes. --shape is its width divided by its height. */
const SIZES = {
  large: 'w-full max-w-[480px]',
  review: 'w-full max-w-[480px] lg:max-w-[calc(260px*var(--shape))]',
  report: 'w-full max-w-[480px] print:w-[calc(1.3in*var(--shape))]',
  small: 'w-[calc(5rem*var(--shape))] shrink-0',
}
type Size = keyof typeof SIZES

/**
 * A photo that opens in its own tab. It is a button and not a link, because a link in a printed report would
 * point to this computer. The button is exactly as big as the photo, so the outlines sit on their places.
 */
function OnePhoto({ photo, name, size, findings = [] }: { photo: Photo; name: string; size: Size; findings?: PhotoFinding[] }) {
  return (
    <button
      type="button"
      title="Enlarge"
      onClick={() => window.open(photoUrl(photo.id), '_blank', 'noreferrer')}
      style={{ '--shape': photo.width / photo.height } as CSSProperties}
      className={`relative block ${SIZES[size]}`}
    >
      <img src={photoUrl(photo.id)} width={photo.width} height={photo.height} alt={name} className="block h-auto w-full shadow-[0_0_0_1px_var(--color-rule)]" />
      <Outlines findings={findings.filter((f) => f.photoId === photo.id)} shape={photo.width / photo.height} />
    </button>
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
      <p className="text-soft">
        {date === 'MOVE_IN' ? 'No move-in photo, so the photo can’t show whether this is new.' : 'No move-out photo'}
      </p>
    )
  }
  return (
    <figure className="print:flex print:items-end print:gap-2">
      <div className="space-y-2 print:flex print:gap-2 print:space-y-0">
        {photos.map((photo, i) => (
          <OnePhoto key={photo.id} photo={photo} name={`${item.name}, ${WHEN[date]} photo ${i + 1}`} size={size} findings={findings} />
        ))}
      </div>
      <figcaption className="mt-1 min-w-[5.5rem] text-[0.92rem] text-soft">{photoDate(view, date)}</figcaption>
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

  const small = large ? '' : 'justify-start! text-left text-[0.88rem] sm:min-h-8'
  const addButton = !locked && (
    <Button
      kind={large || photos.length === 0 ? 'plain' : 'quiet'}
      className={photos.length > 0 ? small : ''}
      disabled={busy}
      onClick={() => input.current?.click()}
      aria-label={`Add ${WHEN[date]} photo of ${item.name}`}
    >
      {busy ? 'Saving photo…' : photos.length ? 'Add another photo' : 'Add photo'}
    </Button>
  )
  // On the phone page the buttons are under the photo. In the move-in record they are beside it, so 26 rows stay short.
  return (
    <div className="space-y-2">
      {photos.length > 0 && (
        <ul className={large ? 'space-y-3' : 'space-y-2'}>
          {photos.map((photo, i) => (
            <li key={photo.id} className={large ? '' : 'flex items-start gap-2'}>
              <OnePhoto photo={photo} name={`${item.name}, ${WHEN[date]} photo ${i + 1}`} size={large ? 'large' : 'small'} findings={findings} />
              {!locked && (
                <div className={large ? '' : 'flex min-w-0 flex-col items-start'}>
                  <Button
                    kind="quiet"
                    className={large ? 'text-[0.88rem]' : small}
                    disabled={busy}
                    aria-label={`Remove ${WHEN[date]} photo ${i + 1} of ${item.name}`}
                    onClick={() => window.confirm('Remove this photo? This can’t be undone.') && run(() => api.deletePhoto(photo.id))}
                  >
                    Remove
                  </Button>
                  {!large && i === photos.length - 1 && addButton}
                </div>
              )}
            </li>
          ))}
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
      {(large || photos.length === 0) && addButton}
      <ErrorNotice error={error} />
    </div>
  )
}
