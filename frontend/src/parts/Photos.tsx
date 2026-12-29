import { useRef } from 'react'
import { api, photoUrl } from '../api'
import { useAction, useInspection } from '../state'
import type { Item, PhotoDate } from '../types'
import { photoDate } from '../words'
import { Button, ErrorNotice } from './basics'

const WHEN = { MOVE_IN: 'move-in', MOVE_OUT: 'move-out' }

export function PhotoRow({ item, date, size = 'h-20' }: { item: Item; date: PhotoDate; size?: string }) {
  const { view } = useInspection()
  const photos = date === 'MOVE_IN' ? item.inPhotos : item.outPhotos
  if (photos.length === 0) return <p className="text-soft">No {WHEN[date]} photo</p>
  return (
    <figure>
      <div className="flex flex-wrap gap-2">
        {photos.map((photo, i) => (
          <a key={photo.id} href={photoUrl(photo.id)} target="_blank" rel="noreferrer" className="block">
            <img
              src={photoUrl(photo.id)}
              width={photo.width}
              height={photo.height}
              alt={`${item.name}, ${WHEN[date]} photo ${i + 1}`}
              className={`${size} w-auto max-w-full border border-rule object-contain`}
            />
          </a>
        ))}
      </div>
      <figcaption className="mt-1 text-[0.92rem] text-soft">{photoDate(view, date)}</figcaption>
    </figure>
  )
}

/** Thumbnails with add and remove. Used wherever photos can still change. */
export function PhotoEditor({ item, date, locked, size }: { item: Item; date: PhotoDate; locked: boolean; size?: string }) {
  const input = useRef<HTMLInputElement>(null)
  const { run, busy, error } = useAction()
  const photos = date === 'MOVE_IN' ? item.inPhotos : item.outPhotos

  async function add(files: FileList | null) {
    for (const file of Array.from(files ?? [])) {
      if (!(await run(() => api.addPhoto(item.id, date, file)))) break
    }
    if (input.current) input.current.value = ''
  }

  return (
    <div className="space-y-2">
      {photos.length > 0 && (
        <ul className="flex flex-wrap gap-3">
          {photos.map((photo, i) => (
            <li key={photo.id}>
              <a href={photoUrl(photo.id)} target="_blank" rel="noreferrer" className="block">
                <img
                  src={photoUrl(photo.id)}
                  width={photo.width}
                  height={photo.height}
                  alt={`${item.name}, ${WHEN[date]} photo ${i + 1}`}
                  className={`${size ?? 'h-20'} w-auto border border-rule object-contain`}
                />
              </a>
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
      {locked && photos.length === 0 && <p className="text-soft">No {WHEN[date]} photo</p>}
      <ErrorNotice error={error} />
    </div>
  )
}
