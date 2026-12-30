import { Fragment, useRef, useState, type ReactNode } from 'react'
import { api } from '../api'
import { Button, ErrorNotice, LabelTag, Notice, PageTitle, RatingText, Sheet } from '../parts/basics'
import { StandInNote } from '../parts/Credits'
import { hasQuote, Highlighted, NoteText } from '../parts/NoteText'
import { openFindings, PhotoCheck, PHOTOS_SENT, savingClears, withWords } from '../parts/PhotoCheck'
import { PhotoRow } from '../parts/Photos'
import { allItems, hasPhotos, useAction, useInspection } from '../state'
import type { FinalLabel, Item, Label, PhotoFinding, Reading } from '../types'
import { count, dateTime, LABEL_MEANINGS, LABEL_WORDS, NOTICE, whyNotCompared } from '../words'

const LABELS: Label[] = ['NORMAL_WEAR', 'DAMAGE', 'MAINTENANCE']

export function Review() {
  const { view } = useInspection()
  const items = allItems(view)
  const unsafe = items.filter((i) => i.unsafe)
  const rest = items.filter((i) => !i.unsafe)
  const worse = rest.filter((i) => i.outcome === 'WORSE')
  const sameWithNote = rest.filter((i) => i.outcome === 'SAME' && i.needsDecision)
  const cannot = rest.filter((i) => i.outcome === 'CANNOT_COMPARE')
  const better = rest.filter((i) => i.outcome === 'BETTER')
  const unchanged = rest.filter((i) => i.outcome === 'SAME' && !i.needsDecision)
  const open = rest.filter((i) => i.outcome === null)
  const { counts } = view
  const sections: SectionProps[] = [
    { title: 'Unsafe', intro: 'Rated 1 at move-out. Look at these first.', items: unsafe },
    { title: 'Got worse', items: worse },
    { title: 'Same rating, with a move-out note', short: 'Same rating', intro: 'The rating didn’t change, but the note may describe something new.', items: sameWithNote },
    { title: 'Can’t be compared', intro: 'A rating is missing, so no change is claimed and no label is suggested.', items: cannot },
    { title: 'Got better', intro: 'A change that needs no label.', items: better },
    { title: 'No change', items: unchanged.filter((i) => !hasPhotos(i)), asList: true },
    { title: 'No change, with photos', items: unchanged.filter(hasPhotos) },
    { title: 'Not entered yet', items: open.filter((i) => i.outPhotos.length === 0), asList: true },
    { title: 'Not rated yet, with a move-out photo', short: 'Not rated yet', items: open.filter((i) => i.outPhotos.length > 0) },
  ].filter((s) => s.items.length > 0)

  if (counts.entered === 0) {
    return (
      <Sheet>
        <PageTitle>What changed</PageTitle>
        <p>Nothing to compare yet. <a className="text-pen underline" href="#/move-out">Enter the move-out</a> first.</p>
      </Sheet>
    )
  }

  return (
    <Sheet>
      <PageTitle aside={<p className="font-semibold" role="status">{counts.decided} of {counts.needDecision} decided</p>}>
        What changed
      </PageTitle>
      <div className="mb-8 space-y-4">
        <p className="text-[1.1rem]">
          {counts.entered} of {count(counts.items, 'item')} entered. {counts.worse} got worse, {counts.same} stayed the same,{' '}
          {counts.better} got better and {counts.cannotCompare} can’t be compared.
        </p>
        <Suggestions />
        <PhotoChecks />
        <StandInNote items={items} />
        <p className="max-w-[80ch] border-y border-ink py-2 font-semibold">{NOTICE}</p>
        {items.some(agreedQuotes) && <p>Highlighted words are the first reading’s evidence.</p>}
      </div>

      <nav aria-label="Sections" className="mb-8 flex flex-wrap gap-x-6 border-b border-ink bg-paper sm:sticky sm:top-0 sm:z-10 sm:-mx-10 sm:flex-nowrap sm:overflow-x-auto sm:px-10">
        {sections.map((s) => (
          <a
            key={s.title}
            href="#/review"
            onClick={(e) => {
              e.preventDefault()
              document.getElementById(sectionId(s.title))?.scrollIntoView()
            }}
            className="flex min-h-11 items-center whitespace-nowrap text-pen underline underline-offset-4"
          >
            {s.short ?? s.title} {s.items.length}
          </a>
        ))}
      </nav>

      <div className="space-y-12">
        {sections.map((s) => <Section key={s.title} {...s} />)}
      </div>

      <div className="mt-12 border-t-2 border-ink pt-5">
        {view.blockers.length > 0
          ? <p>{count(view.blockers.length, 'item')} still {view.blockers.length === 1 ? 'needs' : 'need'} you before the report can be finalized.</p>
          : <p>Every item is decided.</p>}
        <a href="#/report" className="mt-3 inline-flex min-h-11 items-center rounded-[3px] bg-pen px-4 font-semibold text-white hover:bg-pen-dark">Go to the report</a>
      </div>
    </Sheet>
  )
}

function Suggestions() {
  const { view } = useInspection()
  const { run, busy, error } = useAction()
  const { ai } = view
  if (view.finalizedAt) return <Notice>The report is final. Reopen it on the Report page to change a label.</Notice>
  if (!ai.available) {
    return (
      <Notice>
        <strong>AI suggestions are unavailable</strong> because no API key is set. You can still choose every label
        yourself. To turn suggestions on, set ANTHROPIC_API_KEY and start TurnCheck again.
      </Notice>
    )
  }
  return (
    <div className="space-y-3">
      {ai.running ? (
        <p role="status" className="flex items-center gap-3 font-semibold">
          <progress value={ai.done} max={ai.total} className="h-2.5 w-52 accent-pen" />
          Reading notes: {ai.done} of {ai.total}
        </p>
      ) : ai.waiting > 0 ? (
        <Button kind="primary" disabled={busy} onClick={() => run(api.suggestAll)}>
          Suggest labels for {count(ai.waiting, 'item')}
        </Button>
      ) : view.counts.needDecision > 0 ? (
        <p>Every changed item has been read. <a className="text-pen underline" href="#/check-log">See what the checks caught</a></p>
      ) : null}
      <ErrorNotice error={error} />
    </div>
  )
}

/** One button for all photos, and a way back to what is still open. */
function PhotoChecks() {
  const { view } = useInspection()
  const { run, busy, error } = useAction()
  const { photoChecks } = view
  const open = allItems(view).filter((i) => openFindings(i).length > 0)
  if (view.finalizedAt || !allItems(view).some((i) => i.outPhotos.length > 0)) return null
  return (
    <div className="space-y-3">
      {!view.ai.available ? <p>The photo check is unavailable for the same reason.</p>
        : photoChecks.running ? (
          <p role="status" className="flex items-center gap-3 font-semibold">
            <progress value={photoChecks.done} max={photoChecks.total} className="h-2.5 w-52 accent-pen" />
            Checking photos: {photoChecks.done} of {photoChecks.total}
          </p>
        ) : photoChecks.waiting > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Button disabled={busy} onClick={() => run(api.checkAllPhotos)}>Check photos of {count(photoChecks.waiting, 'item')} with AI</Button>
            <p className="text-soft">{PHOTOS_SENT} It says where to look, not what the label is.</p>
          </div>
        )}
      {open.length > 0 && (
        <p>
          {count(photoChecks.openFindings, 'photo finding')} still open:{' '}
          {open.map((i, n) => (
            <Fragment key={i.id}>
              {n > 0 && '; '}
              <a className="text-pen underline" href="#/review" onClick={(e) => { e.preventDefault(); showItem(i.id) }}>{i.room}, {i.name}</a>
            </Fragment>
          ))}
        </p>
      )}
      <ErrorNotice error={error} />
    </div>
  )
}

const showItem = (id: number) => document.getElementById(`item-${id}`)?.scrollIntoView()

/** @property asList only the names, for items that need no attention */
type SectionProps = { title: string; short?: string; intro?: string; items: Item[]; asList?: boolean }

const sectionId = (title: string) => title.toLowerCase().replace(/[^a-z]+/g, '-')

function Section({ title, intro, items, asList }: SectionProps) {
  return (
    <section id={sectionId(title)} className="scroll-mt-16">
      <h2 className="font-serif text-[1.5rem] font-semibold">{title} <span className="font-normal text-soft">({items.length})</span></h2>
      {intro && <p className="text-soft">{intro}</p>}
      {asList ? <p className="mt-2">{items.map((i) => `${i.room}, ${i.name}`).join('; ')}</p> : (
        <div className="mt-3 border-t-2 border-ink">
          {items.map((item) => <Record key={item.id} item={item} />)}
        </div>
      )}
    </section>
  )
}

/** The first reading's words, once both readings agree. A split shows each reading's own words beside its answer. */
function agreedQuotes(item: Item): string[] | undefined {
  const { suggestion } = item
  const agreed = suggestion?.status === 'SUGGESTED' || suggestion?.status === 'REPEATS_EXISTING'
  return agreed ? suggestion.readings[0].quotes : undefined
}

/** A decided item with no open finding is one line, so the list gets shorter as the person works. */
function Record({ item }: { item: Item }) {
  const [shown, setShown] = useState(false)
  if (!item.decision || openFindings(item).length > 0) return <FullRecord item={item} />
  if (shown) return <FullRecord item={item} onHide={() => setShown(false)} />
  return (
    <div className="flex flex-wrap items-center gap-x-4 border-b border-rule py-1.5">
      <h3 id={`item-${item.id}`} className="scroll-mt-16 font-serif text-[1.1rem] font-semibold">{item.room}, {item.name}</h3>
      <LabelTag label={item.decision.finalLabel} by="person" />
      <Button kind="quiet" className="ml-auto" aria-expanded={false} aria-label={`Show ${item.room}, ${item.name}`} onClick={() => setShown(true)}>Show</Button>
    </div>
  )
}

function FullRecord({ item, onHide }: { item: Item; onHide?: () => void }) {
  const quotes = agreedQuotes(item)
  const split = item.suggestion?.status === 'READINGS_DIFFER'
  return (
    // Both dates share the rows for the rating, the note and the photo, so the photos line up. On a phone they stay
    // side by side until there is a finding, which needs a large photo.
    <article
      aria-labelledby={`item-${item.id}`}
      className={`grid gap-x-4 border-b border-rule py-6 lg:grid-cols-[1fr_1fr_350px] lg:grid-rows-[repeat(6,auto)_1fr] lg:gap-x-8 ${openFindings(item).length === 0 ? 'max-lg:grid-cols-2' : ''}`}
    >
      <header className="relative col-span-full">
        {onHide && <Button kind="quiet" className="absolute top-0 right-0" aria-expanded aria-label={`Hide ${item.room}, ${item.name}`} onClick={onHide}>Hide</Button>}
        <h3 id={`item-${item.id}`} className="scroll-mt-16 font-serif text-[1.25rem] font-semibold">
          {item.name}
          {item.unsafe && <span className="ml-3 border-2 border-alarm px-2 py-0.5 font-sans text-base font-semibold text-alarm">Unsafe</span>}
        </h3>
        <p className="text-soft">
          {item.room}, item {item.number}. Age at move-in: <Age item={item} />{!hasPhotos(item) && '. No photos'}
        </p>
      </header>
      <Side title="Move-in" note={<NoteText text={item.inNote} quotes={quotes} />} photos={<PhotoRow item={item} date="MOVE_IN" size="review" />}>
        <RatingText rating={item.inRating} missing="No rating" />
      </Side>
      <MoveOutSide item={item} quotes={quotes} />
      {split && <SplitReadings item={item} />}
      <div className="mt-4 max-lg:col-span-full lg:col-start-3 lg:row-span-6 lg:row-start-2 lg:border-l lg:border-rule lg:pl-6">
        {item.needsDecision ? <Decide item={item} />
          : item.outcome === 'CANNOT_COMPARE' ? <p><strong>Can’t be compared.</strong> {whyNotCompared(item)}</p>
          : item.outcome === null ? <p><strong>Not rated yet.</strong> Rate it on the move-out page.</p>
          : item.outcome === 'BETTER' ? <p><strong>Got better.</strong> No label needed.</p>
          : <p><strong>No change.</strong> No label needed.</p>}
      </div>
    </article>
  )
}

function Age({ item }: { item: Item }) {
  if (!item.age) return <>not given</>
  return <Highlighted text={item.age} quotes={agreedQuotes(item)} />
}

function SplitReadings({ item }: { item: Item }) {
  const { readings, message } = item.suggestion!
  const valid = readings.filter((r) => r.label !== null || r.status === 'NOTHING_NEW')
  return (
    <section aria-label={`Two readings of ${item.name}`} className="mt-4 border-t border-ink pt-3 max-lg:col-span-full lg:col-span-2 lg:col-start-1 lg:row-start-6">
      <h4 className="font-semibold">Readings differ: your call</h4>
      <p className="text-[0.95rem] text-soft">
        {message}
        {valid.length < readings.length && <> <a className="text-pen underline" href="#/check-log">See the rejected answers</a></>}
      </p>
      <div className="mt-3 grid gap-x-8 gap-y-5 sm:grid-cols-2">
        {valid.map((reading) => <OneReading key={reading.number} item={item} reading={reading} />)}
      </div>
    </section>
  )
}

function OneReading({ item, reading }: { item: Item; reading: Reading }) {
  const sources = [
    { name: 'Move-out note', text: item.outNote },
    { name: 'Move-in note', text: item.inNote },
    { name: 'Age at move-in', text: item.age },
  ].filter((s) => hasQuote(s.text, reading.quotes))
  return (
    <div className="space-y-2">
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">Reading {reading.number}</span>
        {reading.label ? <LabelTag label={reading.label} by="ai" /> : <span className="font-semibold">Nothing new in the note</span>}
      </p>
      {item.outcome === 'SAME' && reading.label && <p className="text-[0.95rem]">Same rating, new issue</p>}
      <p>{reading.reason}</p>
      {sources.map((s) => (
        <div key={s.name}>
          <p className="text-[0.92rem] text-soft">{s.name}</p>
          <NoteText text={s.text} quotes={reading.quotes} />
        </div>
      ))}
    </div>
  )
}

function Side({ title, note, photos, children }: { title: string; note: ReactNode; photos: ReactNode; children: ReactNode }) {
  return (
    <div className="row-span-3 mt-4 grid min-w-0 grid-rows-subgrid gap-y-2 lg:row-start-2">
      <h4 className="flex flex-wrap items-end justify-between gap-x-2 border-b border-rule pb-1 text-soft">{title} <span className="text-ink">{children}</span></h4>
      <div>{note}</div>
      <div>{photos}</div>
    </div>
  )
}

/** The move-out record. Its note can be edited here only to take in what a photo check pointed to. */
function MoveOutSide({ item, quotes }: { item: Item; quotes?: string[] }) {
  const { view } = useInspection()
  const { run, busy, error, clear } = useAction()
  const [draft, setDraft] = useState<{ note: string; added: number[] } | null>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const save = async () => {
    const entry = { rating: item.outRating, note: draft!.note, couldNotCheck: item.outStatus === 'COULD_NOT_CHECK', addedFindings: draft!.added }
    if (await run(() => api.saveMoveOut(item.id, entry))) {
      setDraft(null)
      // The changed note may have moved the item to another section.
      window.setTimeout(() => showItem(item.id))
    }
  }
  const add = (finding: PhotoFinding) => {
    setDraft({ note: withWords(draft?.note ?? item.outNote, finding.seen), added: [...(draft?.added ?? []), finding.id] })
    window.setTimeout(() => field.current?.scrollIntoView({ block: 'center' }))
  }
  const cleared = [item.suggestion && 'suggestion', item.decision && 'label'].filter(Boolean).join(' and the ')

  const note = draft && !view.finalizedAt ? (
    <div className="space-y-2">
      <label className="block">
        <span className="font-semibold">Edit the note, then save it</span>
        <textarea
          ref={field}
          value={draft.note}
          rows={4}
          maxLength={2000}
          onChange={(e) => setDraft({ ...draft, note: e.target.value })}
          className="mt-1 block w-full rounded-[3px] border border-ink/55 bg-paper px-3 py-2 font-serif text-[1.08rem]"
        />
      </label>
      {savingClears(item, draft.added, draft.note) && <p>{savingClears(item, draft.added, draft.note)}</p>}
      {cleared && <p>Saving also clears the {cleared} of this item, because they were made for the old note.</p>}
      <div className="flex gap-2">
        <Button kind="primary" disabled={busy} onClick={save}>Save note</Button>
        <Button disabled={busy} onClick={() => { setDraft(null); clear() }}>Cancel</Button>
      </div>
      <ErrorNotice error={error} />
    </div>
  ) : (
    <>
      <NoteText text={item.outNote} quotes={quotes} />
      {item.outNoteFromPhotoCheck && <p className="text-[0.95rem] text-soft">Words were added to this note after a photo check.</p>}
    </>
  )
  return (
    <>
      <Side title="Move-out" note={note} photos={<PhotoRow item={item} date="MOVE_OUT" size="review" findings={openFindings(item)} />}>
        <RatingText rating={item.outRating} missing={item.outStatus === 'COULD_NOT_CHECK' ? 'Couldn’t check' : 'No rating'} />
      </Side>
      <PhotoCheck
        item={item}
        className="mt-3 max-lg:col-span-full lg:col-start-2 lg:row-start-5"
        added={draft?.added ?? []}
        onAdd={add}
      />
    </>
  )
}

function Decide({ item }: { item: Item }) {
  const { view } = useInspection()
  const { run, busy, error } = useAction()
  const [changing, setChanging] = useState(false)
  const [note, setNote] = useState(item.decision?.note ?? '')
  const { suggestion, decision } = item
  const locked = view.finalizedAt !== null
  const same = item.outcome === 'SAME'

  const suggested: FinalLabel | null =
    suggestion?.status === 'SUGGESTED' ? suggestion.label
      : suggestion?.status === 'REPEATS_EXISTING' ? 'NO_NEW_ISSUE'
      : null
  const choices: FinalLabel[] = same ? [...LABELS, 'NO_NEW_ISSUE'] : LABELS
  // With a suggestion to accept, the other labels are one short row. Without one, each explains itself.
  const compact = suggested !== null && !decision
  const choose = async (label: FinalLabel) => {
    if (await run(() => api.decide(item.id, label, note))) setChanging(false)
  }

  return (
    <div className="space-y-4">
      <SuggestionText item={item} />

      {decision && !changing ? (
        <div className="space-y-2">
          <p className="flex flex-wrap items-center gap-2"><span className="font-semibold">Final label</span> <LabelTag label={decision.finalLabel} by="person" /></p>
          <p className="text-[0.95rem] text-soft">{howDecided(item)} {dateTime(decision.decidedAt)}</p>
          {decision.note && <p>Your note: {decision.note}</p>}
          {!locked && <Button kind="quiet" onClick={() => setChanging(true)}>{decision.note ? 'Change label or note' : 'Change label or add a note'}</Button>}
        </div>
      ) : (
        <fieldset disabled={busy || locked} className="space-y-3">
          <legend className="mb-2 font-semibold">Your decision</legend>
          {suggested && !decision && (
            <Button kind="primary" className="w-full" onClick={() => choose(suggested)}>
              {suggested === 'NO_NEW_ISSUE' ? 'Confirm: no new issue' : `Accept: ${LABEL_WORDS[suggested]}`}
            </Button>
          )}
          {compact && <p className="text-[0.95rem]">Or change it to:</p>}
          <div className={compact ? 'flex flex-wrap gap-2' : 'space-y-2'}>
            {choices.filter((c) => decision || c !== suggested).map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={decision?.finalLabel === c}
                onClick={() => choose(c)}
                title={compact && c !== 'NO_NEW_ISSUE' ? LABEL_MEANINGS[c] : undefined}
                className={`block min-h-11 rounded-[3px] border border-ink/55 bg-paper px-3 py-1.5 hover:bg-tint disabled:opacity-50 aria-pressed:border-2 aria-pressed:border-pen ${compact ? 'flex-1 text-center whitespace-nowrap' : 'w-full text-left'}`}
              >
                <strong>{LABEL_WORDS[c]}</strong>
                {!compact && <span className="block text-[0.92rem] leading-snug text-soft">{c === 'NO_NEW_ISSUE' ? 'the note adds nothing to the move-in record' : LABEL_MEANINGS[c]}</span>}
              </button>
            ))}
          </div>
          <label className="block text-[0.95rem]">
            Note for the report (optional)
            <input value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} className="mt-1 block min-h-11 w-full rounded-[3px] border border-ink/55 px-3" />
          </label>
          {decision && (
            <div className="flex gap-3">
              <Button kind="primary" onClick={() => choose(decision.finalLabel)}>Save note</Button>
              <Button onClick={() => { setChanging(false); setNote(decision.note) }}>Cancel</Button>
            </div>
          )}
        </fieldset>
      )}
      <ErrorNotice error={error} />
    </div>
  )
}

function howDecided(item: Item): string {
  const { finalLabel, aiLabel, aiStatus } = item.decision!
  if (aiStatus === 'SUGGESTED' && aiLabel) {
    return finalLabel === aiLabel ? 'Accepted as suggested.' : `Changed by you from ${LABEL_WORDS[aiLabel]}.`
  }
  if (aiStatus === 'REPEATS_EXISTING') {
    return finalLabel === 'NO_NEW_ISSUE' ? 'Confirmed by you.' : 'Changed by you from no new issue.'
  }
  if (aiStatus === 'READINGS_DIFFER') return 'Chosen by you. The two readings differed.'
  return 'Chosen by you without a suggestion.'
}

function SuggestionText({ item }: { item: Item }) {
  const { view } = useInspection()
  const { run, busy, error } = useAction()
  const { suggestion } = item
  if (!suggestion) {
    if (!view.ai.available) return null
    return (
      <div>
        <p className="text-soft">{view.ai.running ? 'Waiting for a suggestion…' : 'No suggestion yet.'}</p>
        {!view.ai.running && !view.finalizedAt && !item.decision && item.outNote && (
          <Button kind="quiet" disabled={busy} onClick={() => run(() => api.suggestOne(item.id))} aria-label={`Suggest a label for ${item.name}`}>Suggest a label</Button>
        )}
        <ErrorNotice error={error} />
      </div>
    )
  }
  if (suggestion.status === 'READINGS_DIFFER') {
    return <p className="border-l-4 border-ink pl-3 font-semibold">Readings differ: your call</p>
  }
  const [first, second] = suggestion.readings
  const rejected = suggestion.readings.reduce((sum, r) => sum + r.rejectedAnswers, 0)
  if (suggestion.status === 'NO_SUGGESTION' || suggestion.status === 'READING_FAILED') {
    const failed = suggestion.status === 'READING_FAILED'
    return (
      <div className={`space-y-1 border-l-4 pl-3 ${failed ? 'border-alarm' : 'border-ink'}`}>
        <p className="font-semibold">{failed ? 'The reading failed: no suggestion' : 'No suggestion: needs your judgment'}</p>
        <p>{suggestion.message}</p>
        {!view.finalizedAt && !item.decision && view.ai.available && item.outNote && (
          <Button kind="quiet" disabled={busy} onClick={() => run(() => api.suggestOne(item.id))}>Ask again</Button>
        )}
        {rejected > 0 && <p><a className="text-pen underline" href="#/check-log">See the rejected answers</a></p>}
        <ErrorNotice error={error} />
      </div>
    )
  }
  return (
    <div className="space-y-2">
      {suggestion.status === 'REPEATS_EXISTING' ? (
        <p className="font-semibold">AI found nothing new in the note</p>
      ) : (
        <>
          {item.outcome === 'SAME' && <p className="font-semibold">Same rating, new issue</p>}
          <p className="flex flex-wrap items-center gap-2"><span className="font-semibold">AI suggests</span> <LabelTag label={suggestion.label!} by="ai" /></p>
        </>
      )}
      <p>{first.reason}</p>
      <p className="text-[0.95rem] text-soft">
        <strong className="text-ink">Two readings agree.</strong>
        {rejected > 0 && <> {count(rejected, 'answer')} failed a check on the way. <a className="text-pen underline" href="#/check-log">See why</a></>}
      </p>
      <details className="text-[0.95rem]">
        <summary className="text-pen">Second reading’s reason</summary>
        <p className="mt-1">{second.reason}</p>
        <p className="text-soft">Its evidence: {second.quotes.map((q) => `“${q}”`).join(', ')}</p>
      </details>
    </div>
  )
}
