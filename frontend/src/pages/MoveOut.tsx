import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { api, ApiError } from '../api'
import { AddItem } from '../parts/AddItem'
import { Button, Notice, RatingText } from '../parts/basics'
import { NoteText } from '../parts/NoteText'
import { openFindings, PhotoCheck, savingClears, withWords } from '../parts/PhotoCheck'
import { PhotoEditor, PhotoRow } from '../parts/Photos'
import { hasPhotos, useInspection } from '../state'
import type { Item } from '../types'
import { count, RATING_WORDS, time } from '../words'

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
    <main className="mx-auto max-w-[480px] bg-paper shadow-[0_1px_3px_rgb(27_35_48/0.18)]">
      <div className="sticky top-0 z-10 border-b-2 border-ink bg-paper px-4 pt-3 pb-2.5">
        <label className="block">
          <span className="text-[0.9rem] text-soft">Move-out entry, room {index + 1} of {view.rooms.length}</span>
          <select
            value={current.name}
            onChange={(e) => go(e.target.value)}
            className="mt-0.5 block min-h-11 w-full rounded-[3px] border border-ink/55 bg-paper px-2 font-serif text-[1.35rem] font-semibold"
          >
            {view.rooms.map((r) => (
              <option key={r.name} value={r.name}>
                {r.name} ({r.items.filter(done).length} of {r.items.length})
              </option>
            ))}
          </select>
        </label>
      </div>

      {locked && <div className="p-4"><Notice>The report is final. Reopen it on the Report page to make changes.</Notice></div>}

      <ol key={current.name} className="divide-y-8 divide-desk">
        {current.items.map((item) => (
          <li key={item.id}><Entry item={item} locked={locked} /></li>
        ))}
      </ol>

      <div className="space-y-4 border-t-8 border-desk px-4 py-5">
        {!locked && <AddItem room={current.name} />}
        <p role="status">
          {current.items.every(done)
            ? `${current.name} is complete.`
            : `${count(current.items.filter((i) => !done(i)).length, 'item')} left in ${current.name}.`}
        </p>
        <div className="flex gap-3">
          {previous && <Button className="flex-1" onClick={() => go(previous.name)}>Back: {previous.name}</Button>}
          {next ? (
            <Button kind="primary" className="flex-1" onClick={() => go(next.name)}>Next: {next.name}</Button>
          ) : (
            <Button kind="primary" className="flex-1" onClick={() => (window.location.hash = '#/review')}>Go to review</Button>
          )}
        </div>
        <p className="text-[0.92rem] text-soft">{view.counts.entered} of {view.counts.items} items entered in the whole apartment.</p>
      </div>
    </main>
  )
}

type Draft = { rating: number | null; note: string; couldNotCheck: boolean; addedFindings: number[] }

function Entry({ item, locked }: { item: Item; locked: boolean }) {
  const { setView } = useInspection()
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
    <section aria-labelledby={id + 'name'} className="space-y-4 px-4 py-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id={id + 'name'} className="font-serif text-[1.3rem] leading-tight font-semibold">{item.name}</h2>
          <p className="text-[0.95rem] text-soft">
            Item {item.number}{item.age && `. Age at move-in: ${item.age}`}{!hasPhotos(item) && '. No photos'}
          </p>
        </div>
        <p role="status" className="pt-1 text-right text-[0.92rem] whitespace-nowrap">
          {status === 'saving' || status === 'waiting' ? <span className="text-soft">Saving…</span>
            : status === 'held' ? <span className="font-semibold">Not saved yet</span>
            : status === 'failed' ? <span className="font-semibold text-alarm">Not saved</span>
            : done(item) && item.outSavedAt ? <span className="font-semibold text-pen">Saved {time(item.outSavedAt)}</span>
            : <span className="text-soft">Not entered</span>}
        </p>
      </div>

      <div className="space-y-2 border-l-4 border-rule pl-3">
        <p>At move-in: <RatingText rating={item.inRating} missing="no rating" /></p>
        <NoteText text={item.inNote} empty="No move-in note" />
        <PhotoRow item={item} date="MOVE_IN" size="large" />
      </div>

      <fieldset disabled={locked}>
        <legend className="mb-1.5 font-semibold">Rating now</legend>
        <div className="grid grid-cols-5 gap-1.5">
          {[1, 2, 3, 4, 5].map((rating) => {
            const chosen = draft.rating === rating
            return (
              <button
                key={rating}
                type="button"
                aria-pressed={chosen}
                onClick={() => change({ ...draft, rating, couldNotCheck: false }, 0)}
                className={`flex min-h-[68px] flex-col items-center justify-center rounded-[3px] border-2 ${
                  chosen ? 'border-pen bg-pen text-white' : 'border-ink/55 bg-paper hover:bg-tint'
                }`}
              >
                <span className="text-[1.5rem] leading-none font-semibold tabular-nums">{rating}</span>
                <span className="mt-1 text-[0.86rem] leading-none">{RATING_WORDS[rating]}</span>
              </button>
            )
          })}
        </div>
        <button
          type="button"
          aria-pressed={draft.couldNotCheck}
          onClick={() => change({ ...draft, rating: null, couldNotCheck: !draft.couldNotCheck }, 0)}
          className={`mt-1.5 min-h-12 w-full rounded-[3px] border-2 font-semibold ${
            draft.couldNotCheck ? 'border-pen bg-pen text-white' : 'border-ink/55 bg-paper hover:bg-tint'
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
          rows={2}
          maxLength={2000}
          onChange={(e) => change({ ...draft, note: e.target.value }, 700)}
          onBlur={() => status !== 'held' && void save()}
          className="mt-1.5 block w-full rounded-[3px] border border-ink/55 bg-paper px-3 py-2 font-serif text-[1.08rem] font-normal"
        />
      </label>
      {!draft.note.trim() && (wentDown || draft.couldNotCheck) && (
        <p className="!mt-1.5 text-[0.95rem]">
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

      <PhotoEditor item={item} date="MOVE_OUT" locked={locked} large findings={findings} />
      <div ref={photoCheck}>
        <PhotoCheck
          item={item}
          added={draft.addedFindings}
          beforeCheck={save}
          onAdd={(finding) => {
            change({ ...draft, note: withWords(draft.note, finding.seen), addedFindings: [...draft.addedFindings, finding.id] }, 0)
            noteField.current?.scrollIntoView({ block: 'center' })
          }}
        />
      </div>
    </section>
  )
}
