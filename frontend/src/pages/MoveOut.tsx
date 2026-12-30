import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { api, ApiError, photoUrl } from '../api'
import { AddItem } from '../parts/AddItem'
import { Button, Notice, RATING_COLOUR, RatingText } from '../parts/basics'
import { NoteText } from '../parts/NoteText'
import { openFindings, PhotoCheck, savingClears, withWords } from '../parts/PhotoCheck'
import { PhotoEditor, PhotoRow, sharedColumns } from '../parts/Photos'
import { hasPhotos, useInspection } from '../state'
import type { Item } from '../types'
import { count, longDate, RATING_WORDS, time } from '../words'

const done = (item: Item) => item.outStatus !== 'NOT_ENTERED'

/** One room at a time, for one hand on a phone. */
export function MoveOut({ room }: { room?: string }) {
  const { view } = useInspection()
  const found = view.rooms.findIndex((r) => r.name === room)
  const index = found >= 0 ? found : Math.max(0, view.rooms.findIndex((r) => !r.items.every(done)))
  const current = view.rooms[index]
  // The address always names the room. Otherwise finishing a room would make the next one the first open room.
  useEffect(() => {
    if (found < 0) window.location.replace(`#/move-out/${encodeURIComponent(current.name)}`)
  }, [found, current.name])
  const next = view.rooms[index + 1]
  const previous = view.rooms[index - 1]
  const locked = view.finalizedAt !== null
  const go = (name: string) => (window.location.hash = `#/move-out/${encodeURIComponent(name)}`)

  return (
    <main className="mx-auto max-w-[30rem] lg:grid lg:max-w-none lg:grid-cols-[18rem_minmax(0,1fr)] lg:items-start">
      <div className="sticky top-0 z-10 border-b border-rule bg-desk px-4 pt-3 pb-3 lg:border-b-0 lg:bg-transparent lg:pt-7 lg:pl-8">
        <div className="mb-4 hidden lg:block">
          <h1 className="text-[1.35rem]">Move-out entry</h1>
          <p className="mt-1 text-[0.95rem] text-soft tabular-nums">{view.counts.entered} of {view.counts.items} items entered</p>
          <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-raised">
            <div className="h-full rounded-full bg-excellent transition-[width]" style={{ width: `${(100 * view.counts.entered) / view.counts.items}%` }} />
          </div>
        </div>
        <label className="block lg:hidden">
          <span className="text-[0.9rem] text-soft">Move-out entry, room {index + 1} of {view.rooms.length}</span>
          <select
            value={current.name}
            onChange={(e) => go(e.target.value)}
            className="mt-1 block min-h-12 w-full rounded-ctl border border-line bg-desk px-3 text-[1.25rem] font-semibold"
          >
            {view.rooms.map((r) => (
              <option key={r.name} value={r.name}>
                {r.name} ({r.items.filter(done).length} of {r.items.length})
              </option>
            ))}
          </select>
        </label>
        <nav aria-label="Rooms" className="-mx-2.5 hidden space-y-1 lg:block">
          {view.rooms.map((r) => {
            const entered = r.items.filter(done).length
            const photo = r.items.flatMap((i) => i.inPhotos)[0]
            return (
              <a
                key={r.name}
                href={`#/move-out/${encodeURIComponent(r.name)}`}
                aria-current={r.name === current.name ? 'true' : undefined}
                className="flex items-center gap-3 rounded-[0.65rem] p-2.5 hover:bg-desk/70 aria-[current]:bg-desk aria-[current]:shadow-sheet"
              >
                {photo
                  ? <img src={photoUrl(photo.id)} alt="" className="h-11 w-14 rounded-photo object-cover" />
                  : <span className="h-11 w-14 rounded-photo border border-rule" />}
                <span className="min-w-0 flex-1 leading-snug">
                  <span className="block font-semibold">{r.name}</span>
                  {/* In words, because a check mark alone looks like something to click. */}
                  <span className={`flex items-center gap-1.5 text-[0.88rem] tabular-nums ${entered === r.items.length ? 'text-excellent' : 'text-soft'}`}>
                    {entered === r.items.length && (
                      <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m2.5 8.6 3.5 3.5 7.5-8" /></svg>
                    )}
                    {entered} of {r.items.length} entered
                  </span>
                </span>
              </a>
            )
          })}
        </nav>
      </div>

      <div className="lg:px-8">
        {locked && <div className="p-4 lg:px-0"><Notice>The report is final. Reopen it on the Report page to make changes.</Notice></div>}

        <ol key={current.name} className="bg-desk max-lg:divide-y max-lg:divide-rule lg:space-y-6 lg:bg-transparent lg:pt-6">
          {current.items.map((item) => (
            <li key={item.id} className="lg:rounded-sheet lg:bg-desk lg:px-6 lg:shadow-sheet"><Entry item={item} locked={locked} /></li>
          ))}
        </ol>

        <div className="space-y-4 border-rule bg-desk px-4 py-6 max-lg:border-t lg:bg-transparent lg:px-0">
          {!locked && <AddItem room={current.name} />}
          <p role="status">
            {current.items.every(done)
              ? `${current.name} is complete.`
              : `${count(current.items.filter((i) => !done(i)).length, 'item')} left in ${current.name}.`}
          </p>
          <div className="flex gap-3 lg:max-w-[34rem]">
            {previous && <Button className="flex-1" onClick={() => go(previous.name)}>Back: {previous.name}</Button>}
            {next ? (
              <Button kind="primary" className="flex-1" onClick={() => go(next.name)}>Next: {next.name}</Button>
            ) : (
              <Button kind="primary" className="flex-1" onClick={() => (window.location.hash = '#/review')}>Go to review</Button>
            )}
          </div>
          <p className="text-[0.92rem] text-soft lg:hidden">{view.counts.entered} of {view.counts.items} items entered in the whole apartment.</p>
        </div>
      </div>
    </main>
  )
}

type Draft = { rating: number | null; note: string; couldNotCheck: boolean; addedFindings: number[] }

function Entry({ item, locked }: { item: Item; locked: boolean }) {
  const { view, setView } = useInspection()
  const id = useId()
  const [draft, setDraft] = useState<Draft>({
    rating: item.outRating,
    note: item.outNote,
    couldNotCheck: item.outStatus === 'COULD_NOT_CHECK',
    addedFindings: [],
  })
  const [status, setStatus] = useState<'idle' | 'waiting' | 'held' | 'saving' | 'failed'>('idle')
  const [error, setError] = useState('')
  const pending = useRef<Draft | null>(null)
  const timer = useRef<number>(undefined)
  const noteField = useRef<HTMLTextAreaElement>(null)
  const photoCheck = useRef<HTMLDivElement>(null)
  const findings = openFindings(item)

  const save = useCallback(async () => {
    window.clearTimeout(timer.current)
    const entry = pending.current
    if (!entry) return
    pending.current = null
    setStatus('saving')
    try {
      setView(await api.saveMoveOut(item.id, entry))
      // Something typed or added meanwhile has set its own status.
      if (!pending.current) setStatus('idle')
      setDraft((d) => ({ ...d, addedFindings: d.addedFindings.filter((f) => !entry.addedFindings.includes(f)) }))
      setError('')
    } catch (e) {
      pending.current ??= entry
      setStatus('failed')
      setError(e instanceof ApiError ? e.message : 'The entry could not be saved.')
    }
  }, [item.id, setView])

  // A note that is still being typed is saved when the person leaves the room or puts the phone away.
  useEffect(() => {
    const flush = () => void save()
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [save])

  // A changed note can clear the findings. So while there are any, or the photo is being read, it waits for the person.
  const deciding = item.checkingPhotos || findings.length > 0
  useEffect(() => {
    if (status === 'held' && !deciding) void save()
  }, [status, deciding, save])

  function change(next: Draft, wait: number) {
    setDraft(next)
    pending.current = next
    window.clearTimeout(timer.current)
    if (deciding && next.note.trim() !== item.outNote) setStatus('held')
    else if (wait === 0) void save()
    else {
      setStatus('waiting')
      timer.current = window.setTimeout(save, wait)
    }
  }

  const wentDown = draft.rating !== null && item.inRating !== null && draft.rating < item.inRating
  return (
    <section aria-labelledby={id + 'name'} style={sharedColumns(item)} className="space-y-4 px-4 py-6 lg:grid lg:[grid-template-columns:var(--both)_23rem] lg:gap-x-6 lg:space-y-0 lg:px-0 lg:pt-5 lg:pb-6">
      <div className="flex items-start justify-between gap-3 lg:col-span-full lg:mb-4">
        <div>
          <h2 id={id + 'name'} className="text-[1.45rem]">{item.name}</h2>
          <p className="text-[0.95rem] text-soft">
            Item {item.number}{item.age && `. Age at move-in: ${item.age}`}{!hasPhotos(item) && '. No photos'}
          </p>
        </div>
        <p role="status" className="pt-1 text-right text-[0.92rem] whitespace-nowrap">
          {status === 'saving' || status === 'waiting' ? <span className="text-soft">Saving…</span>
            : status === 'held' ? <span className="font-semibold">Not saved yet</span>
            : status === 'failed' ? <span className="font-semibold text-alarm">Not saved</span>
            : done(item) && item.outSavedAt ? <span className="text-soft">Saved {time(item.outSavedAt)}</span>
            : <span className="text-soft">Not entered</span>}
        </p>
      </div>

      <div className="space-y-2.5 rounded-ctl bg-panel p-3 lg:col-start-1 lg:row-start-2 lg:bg-transparent lg:p-0">
        <p className="flex flex-wrap items-baseline justify-between gap-x-4"><span className="font-semibold">Move-in <span className="font-normal text-soft">{view.moveInDate && longDate(view.moveInDate)}</span></span><RatingText rating={item.inRating} missing="No rating" /></p>
        <PhotoRow item={item} date="MOVE_IN" size="entry" />
        <NoteText text={item.inNote} empty="No move-in note" />
      </div>

      <div className="space-y-4 lg:col-start-3 lg:row-span-2 lg:row-start-2 lg:self-start lg:rounded-ctl lg:bg-panel lg:p-5">
        <fieldset disabled={locked}>
          <legend className="mb-2 font-semibold">Rating now</legend>
          <div className="grid grid-cols-5 gap-1.5">
            {[1, 2, 3, 4, 5].map((rating) => {
              const chosen = draft.rating === rating
              return (
                <button
                  key={rating}
                  type="button"
                  aria-pressed={chosen}
                  onClick={() => change({ ...draft, rating, couldNotCheck: false }, 0)}
                  className={`flex min-h-[4.25rem] flex-col items-center justify-center rounded-ctl border ${
                    chosen ? RATING_COLOUR[rating] : 'border-edge bg-desk hover:border-ink/50 hover:bg-panel'
                  }`}
                >
                  <span className="text-[1.5rem] leading-none font-semibold tabular-nums">{rating}</span>
                  <span className="mt-1 text-[0.8rem] leading-none">{RATING_WORDS[rating]}</span>
                </button>
              )
            })}
          </div>
          <button
            type="button"
            aria-pressed={draft.couldNotCheck}
            onClick={() => change({ ...draft, rating: null, couldNotCheck: !draft.couldNotCheck }, 0)}
            className={`mt-1.5 min-h-12 w-full rounded-ctl border font-semibold ${
              draft.couldNotCheck ? 'border-ink bg-ink text-onact' : 'border-edge bg-desk hover:border-ink/50 hover:bg-panel'
            }`}
          >
            Couldn’t check
          </button>
        </fieldset>

        <label className="block font-semibold">
          Note
          <textarea
            ref={noteField}
            value={draft.note}
            disabled={locked}
            rows={3}
            maxLength={2000}
            onChange={(e) => change({ ...draft, note: e.target.value }, 700)}
            onBlur={() => status !== 'held' && void save()}
            className="mt-1.5 block w-full rounded-ctl border border-line bg-desk px-3 py-2 text-[1.08rem] font-normal"
          />
        </label>
        {!draft.note.trim() && (wentDown || draft.couldNotCheck) && (
          <p className="text-[0.95rem]">
            {wentDown ? 'The rating went down. Write what you see: the suggested label is based on this note.' : 'Write why it couldn’t be checked.'}
          </p>
        )}
        {status === 'held' && !item.checkingPhotos && (
          <div className="space-y-2">
            <p>{savingClears(item, draft.addedFindings, draft.note) ?? 'Edit the note if you like, then save it.'}</p>
            <div className="flex flex-wrap gap-2">
              <Button kind="primary" onClick={save}>Save note</Button>
              <Button onClick={() => change({ ...draft, note: item.outNote, addedFindings: [] }, 0)}>Cancel</Button>
              {findings.length > draft.addedFindings.length && (
                <Button kind="quiet" onClick={() => photoCheck.current?.scrollIntoView({ block: 'center' })}>Back to the findings</Button>
              )}
            </div>
          </div>
        )}
        {status === 'failed' && (
          <Notice tone="error">
            <p>{error}</p>
            <Button kind="quiet" onClick={save}>Save again</Button>
          </Notice>
        )}
      </div>

      <div className="space-y-2.5 lg:col-start-2 lg:row-start-2">
        <p className="hidden font-semibold lg:block">Move-out <span className="font-normal text-soft">{view.moveOutDate && longDate(view.moveOutDate)}</span></p>
        <PhotoEditor item={item} date="MOVE_OUT" locked={locked} size="entry" findings={findings} />
      </div>

      <div ref={photoCheck} className="lg:col-span-2 lg:col-start-1 lg:row-start-3">
        <PhotoCheck
          item={item}
          className="border-t border-rule pt-4 lg:mt-3"
          added={draft.addedFindings}
          beforeCheck={save}
          onAdd={(finding) => {
            change({ ...draft, note: withWords(draft.note, finding.seen), addedFindings: [...draft.addedFindings, finding.id] }, 0)
            noteField.current?.scrollIntoView({ block: window.innerWidth < 1024 ? 'center' : 'nearest' })
          }}
        />
      </div>
    </section>
  )
}
