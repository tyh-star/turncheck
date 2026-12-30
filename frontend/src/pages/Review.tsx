import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { api, photoUrl } from '../api'
import { Button, ErrorNotice, FILLED, Jump, LabelTag, Notice, PageTitle, RatingText, Sheet, UnsafeTag } from '../parts/basics'
import { StandInNote } from '../parts/Credits'
import { Highlighted, NoteText } from '../parts/NoteText'
import { openFindings, PhotoCheck, savingClears, withWords } from '../parts/PhotoCheck'
import { PhotoRow, sharedColumns } from '../parts/Photos'
import { allItems, hasPhotos, useAction, useFocusAfter, useInspection } from '../state'
import type { FinalLabel, Item, Label, PhotoFinding, Reading } from '../types'
import { count, dateTime, LABEL_MEANINGS, LABEL_WORDS, longDate, NOTICE, whyNotCompared } from '../words'

const LABELS: Label[] = ['NORMAL_WEAR', 'DAMAGE', 'MAINTENANCE']
const undecided = (item: Item) => item.needsDecision && !item.decision

/** One item at a time: both photos, both notes, the suggestion and the decision. All items are in the strip below. */
export function Review() {
  const { view } = useInspection()
  if (view.counts.entered === 0) {
    return (
      <Sheet>
        <PageTitle>What changed</PageTitle>
        <p>Nothing to compare yet. <a className="underline" href="#/move-out">Enter the move-out</a> first.</p>
      </Sheet>
    )
  }
  return <Desk />
}

function groups(items: Item[]): { title: string; items: Item[] }[] {
  const rest = items.filter((i) => !i.unsafe)
  const same = rest.filter((i) => i.outcome === 'SAME')
  return [
    { title: 'Unsafe', items: items.filter((i) => i.unsafe) },
    { title: 'Got worse', items: rest.filter((i) => i.outcome === 'WORSE') },
    { title: 'Same rating, new note', items: same.filter((i) => i.needsDecision) },
    { title: 'Can’t be compared', items: rest.filter((i) => i.outcome === 'CANNOT_COMPARE') },
    { title: 'Got better', items: rest.filter((i) => i.outcome === 'BETTER') },
    { title: 'No change', items: same.filter((i) => !i.needsDecision) },
    { title: 'Not entered yet', items: rest.filter((i) => i.outcome === null) },
  ].filter((g) => g.items.length > 0)
}

function Desk() {
  const { view } = useInspection()
  const shown = groups(allItems(view))
  const all = shown.flatMap((g) => g.items)
  const [picked, setPicked] = useState((all.find(undecided) ?? all[0]).id)
  const at = Math.max(0, all.findIndex((i) => i.id === picked))
  const item = all[at]
  const next = [...all.slice(at + 1), ...all.slice(0, at)].find(undecided)
  // "Next" goes away with its item. The focus goes to the new item's name and not to its first button, so that
  // pressing Enter again never accepts a label nobody has looked at.
  const forward = useRef(false)
  useEffect(() => {
    if (forward.current) document.getElementById(`item-${picked}`)?.focus()
    forward.current = false
  }, [picked])
  return (
    <main className="flex flex-col lg:h-[calc(100dvh-3.5rem-1px)] lg:overflow-hidden">
      <Stage
        key={item.id}
        item={item}
        onward={!undecided(item) && (
          next ? <Button kind="primary" className="w-full" data-onward onClick={() => { forward.current = true; setPicked(next.id) }}>Next: {next.name}</Button>
            : view.blockers.length === 0 && <a href="#/report" data-onward className="flex min-h-11 items-center justify-center rounded-ctl bg-act font-semibold text-onact hover:brightness-90">Go to the report</a>
        )}
      />
      <Strip groups={shown} picked={item} pick={setPicked} />
    </main>
  )
}

/** Every item as a small photo, in the order a person should look at them. */
function Strip({ groups, picked, pick }: { groups: { title: string; items: Item[] }[]; picked: Item; pick: (id: number) => void }) {
  const { view } = useInspection()
  const { counts } = view
  const strip = useRef<HTMLElement>(null)
  useEffect(() => { strip.current?.querySelector('[aria-current=true]')?.scrollIntoView?.({ inline: 'center', block: 'nearest' }) }, [picked.id])
  return (
    <div className="border-rule bg-desk max-lg:order-first max-lg:border-b lg:border-t">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 pt-3 lg:px-8 short:pt-2">
        <h1 className="text-[1.05rem]">What changed</h1>
        <p className="text-soft">
          {counts.entered} of {count(counts.items, 'item')} entered. {counts.worse} got worse, {counts.same} stayed the same,{' '}
          {counts.better} got better and {counts.cannotCompare} can’t be compared.
        </p>
        <div className="flex items-center gap-x-6 lg:ml-auto">
          <Suggestions />
          <p role="status" className="font-semibold whitespace-nowrap">{counts.decided} of {counts.needDecision} decided</p>
        </div>
      </div>
      <nav ref={strip} aria-label="Items" onWheel={(e) => { e.currentTarget.scrollLeft += e.deltaY }} onKeyUp={(e) => e.key === 'Tab' && (e.target as Element).scrollIntoView({ inline: 'nearest', block: 'nearest' })} className="flex gap-7 overflow-x-auto px-5 pt-2 pb-3 lg:px-8 short:pt-1.5 short:pb-2">
        {groups.map((group) => (
          <section key={group.title} aria-label={group.title} className="shrink-0">
            <h2 className="mb-1.5 text-[0.85rem] font-normal tracking-normal text-soft short:mb-1">{group.title} <span className="tabular-nums">{group.items.length}</span></h2>
            <div className="flex gap-2">{group.items.map((item) => <Thumb key={item.id} item={item} current={item.id === picked.id} onPick={() => pick(item.id)} />)}</div>
          </section>
        ))}
      </nav>
    </div>
  )
}

function Thumb({ item, current, onPick }: { item: Item; current: boolean; onPick: () => void }) {
  const photo = item.outPhotos[0] ?? item.inPhotos[0]
  const open = openFindings(item).length
  const state = item.decision ? LABEL_WORDS[item.decision.finalLabel] : item.needsDecision ? 'not decided' : 'no label needed'
  return (
    <button type="button" aria-current={current} aria-label={`${item.room}, ${item.name}, ${state}`} title={`${item.room}, ${item.name}`} onClick={onPick} className="group w-[5.6rem] scroll-mx-3 text-left short:w-[4.4rem]">
      <span className={`relative block h-[3.7rem] overflow-hidden short:h-[2.8rem] rounded-photo bg-raised ${current ? 'outline-[3px] outline-offset-2 outline-act' : 'outline-ink/40 outline-offset-2 group-hover:outline-2'}`}>
        {photo ? <img src={photoUrl(photo.id)} alt="" loading="lazy" className="size-full object-cover" />
          : <span aria-hidden="true" className="flex size-full items-center justify-center text-[0.75rem] text-soft">No photo</span>}
        {item.unsafe && <span aria-hidden="true" className="absolute top-1 left-1 size-3 rounded-full bg-alarm ring-2 ring-white" />}
        {open > 0 && <span aria-hidden="true" className="absolute top-1 right-1 size-[1.2rem] rounded-full bg-ai text-center text-[0.72rem] leading-[1.2rem] font-semibold text-white shadow-[0_0_0_1.5px_#fff]">{open}</span>}
      </span>
      <span aria-hidden="true" className={`mt-1.5 block h-[0.2rem] rounded-full ${item.decision ? FILLED[item.decision.finalLabel] : item.needsDecision ? 'bg-rule' : 'bg-transparent'}`} />
      <span aria-hidden="true" className={`mt-0.5 block truncate text-[0.8rem] short:hidden ${current ? '' : 'text-soft'}`}>{item.name}</span>
    </button>
  )
}

/** The suggestions for all items: the button, the progress, and what the checks caught. */
function Suggestions() {
  const { view } = useInspection()
  const { run, busy, error } = useAction()
  const { ai, photoChecks } = view
  if (view.finalizedAt || !ai.available) return null
  return (
    <>
      {ai.running ? <Progress what="Reading notes" {...ai} />
        : ai.waiting > 0 ? <Button kind="primary" disabled={busy} onClick={() => run(api.suggestAll)}>Suggest labels for {count(ai.waiting, 'item')}</Button>
        : view.counts.needDecision > 0 && <a className="text-soft underline decoration-line underline-offset-4 hover:text-ink" href="#/check-log">See what the checks caught</a>}
      {photoChecks.running && <Progress what="Checking photos" {...photoChecks} />}
      <ErrorNotice error={error} />
    </>
  )
}

function Progress({ what, done, total }: { what: string; done: number; total: number }) {
  return (
    <p role="status" className="flex items-center gap-3 whitespace-nowrap">
      {what}: {done} of {total}
      <span aria-hidden="true" className="h-1.5 w-32 overflow-hidden rounded-full bg-rule"><span className="block h-full bg-ai" style={{ width: `${(100 * done) / Math.max(1, total)}%` }} /></span>
    </p>
  )
}

function Stage({ item, onward }: { item: Item; onward: ReactNode }) {
  const { view } = useInspection()
  const quotes = agreedQuotes(item)
  const decision = useRef<HTMLElement>(null)
  return (
    // The photos take the height that is left. Both dates share the rows, so photos and notes line up. On a phone they
    // stay side by side until there is a finding, which needs a large photo.
    <article
      aria-labelledby={`item-${item.id}`}
      style={sharedColumns(item)}
      className={`grid gap-x-6 bg-desk px-5 py-4 lg:bg-transparent lg:px-14 lg:pt-9 lg:pb-7 short:pt-5.5 short:pb-4.5 lg:min-h-0 lg:flex-1 lg:[grid-template-columns:var(--both)_25rem] lg:overflow-y-auto ${hasPhotos(item) ? 'lg:grid-rows-[auto_auto_minmax(12rem,1fr)_auto_auto] short:grid-rows-[auto_auto_minmax(8rem,1fr)_auto_auto]' : 'lg:grid-rows-[auto_auto_auto_auto_minmax(0,1fr)]'} ${openFindings(item).length === 0 ? 'max-lg:grid-cols-2' : ''}`}
    >
      {/* The white sheet behind the photos and the words about them. */}
      <div aria-hidden="true" className="-mx-6 -my-4 rounded-sheet bg-desk shadow-sheet short:-my-3 max-lg:hidden lg:col-span-2 lg:col-start-1 lg:row-span-5 lg:row-start-1" />
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 max-lg:col-span-full lg:col-span-2 lg:col-start-1 lg:row-start-1">
        <div>
          <h2 id={`item-${item.id}`} tabIndex={-1} className="text-[1.9rem] short:text-[1.5rem]">{item.name}{item.unsafe && <UnsafeTag />}</h2>
          <p className="text-soft">{item.room}, item {item.number}. Age at move-in: <Age item={item} />{!hasPhotos(item) && '. No photos'}</p>
        </div>
        <Jump from={item.inRating} to={item.outRating} />
      </header>
      <Side title="Move-in" date={view.moveInDate} note={<NoteText text={item.inNote} quotes={quotes} />} photos={<PhotoRow item={item} date="MOVE_IN" size="review" />} className="lg:col-start-1">
        <RatingText rating={item.inRating} missing="No rating" />
      </Side>
      <MoveOutSide item={item} quotes={quotes} />
      <aside ref={decision} tabIndex={-1} aria-label="Decision" className="flex flex-col gap-5 rounded-sheet bg-panel p-5 short:gap-3 short:p-4 max-lg:col-span-full max-lg:mt-5 lg:-my-4 lg:-mr-6 lg:ml-5 lg:bg-desk lg:p-6 lg:shadow-sheet short:lg:-my-3 lg:col-start-3 lg:row-span-5 lg:row-start-1 lg:overflow-y-auto">
        {item.needsDecision ? <Decide item={item} panel={decision} />
          : item.outcome === 'CANNOT_COMPARE' ? <p><strong>Can’t be compared.</strong> {whyNotCompared(item)}</p>
          : item.outcome === null ? <p><strong>Not rated yet.</strong> Rate it on the move-out page.</p>
          : item.outcome === 'BETTER' ? <p><strong>Got better.</strong> No label needed.</p>
          : <p><strong>No change.</strong> No label needed.</p>}
        {onward}
        <div className="mt-auto space-y-2 text-[0.88rem] text-soft">
          <p>{NOTICE}</p>
          {quotes && <p>Underlined words are the first reading’s evidence.</p>}
          <StandInNote items={[item]} />
        </div>
      </aside>
    </article>
  )
}

/** The first reading's words, once both readings agree. A split shows each reading's own words beside its answer. */
function agreedQuotes(item: Item): string[] | undefined {
  const { suggestion } = item
  const agreed = suggestion?.status === 'SUGGESTED' || suggestion?.status === 'REPEATS_EXISTING'
  return agreed ? suggestion.readings[0].quotes : undefined
}

function Age({ item }: { item: Item }) {
  if (!item.age) return <>not given</>
  return <Highlighted text={item.age} quotes={agreedQuotes(item)} />
}

/** One date: the rating, then the photo as large as it can be, then the words. */
function Side({ title, date, note, photos, children, className = '' }: { title: string; date: string | null; note: ReactNode; photos: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`mt-3 grid min-w-0 gap-y-2 short:mt-1.5 short:gap-y-1.5 max-lg:row-span-3 max-lg:grid-rows-subgrid lg:row-span-3 lg:row-start-2 lg:grid-rows-subgrid ${className}`}>
      <h3 className="flex flex-wrap items-end justify-between gap-x-3 text-base font-normal tracking-normal">
        <span><strong className="font-semibold">{title}</strong>{date && <span className="text-soft max-sm:hidden"> {longDate(date)}</span>}</span>
        <span>{children}</span>
      </h3>
      <div className="min-h-0">{photos}</div>
      <div className="text-[1.15rem]">{note}</div>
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
    if (await run(() => api.saveMoveOut(item.id, entry))) setDraft(null)
  }
  const add = (finding: PhotoFinding) => {
    setDraft({ note: withWords(draft?.note ?? item.outNote, finding.seen), added: [...(draft?.added ?? []), finding.id] })
    window.setTimeout(() => field.current?.scrollIntoView({ block: 'nearest' }))
  }
  const cleared = [item.suggestion && 'suggestion', item.decision && 'label'].filter(Boolean).join(' and the ')

  const note = draft && !view.finalizedAt ? (
    <div className="space-y-2">
      <label className="block">
        <span className="font-semibold">Edit the note, then save it</span>
        <textarea
          ref={field}
          value={draft.note}
          rows={3}
          maxLength={2000}
          onChange={(e) => setDraft({ ...draft, note: e.target.value })}
          className="mt-1 block w-full rounded-ctl border border-line bg-panel px-3 py-2"
        />
      </label>
      {savingClears(item, draft.added, draft.note) && <p>{savingClears(item, draft.added, draft.note)}</p>}
      {cleared && <p className="text-[0.95rem] text-soft">Saving also clears the {cleared} of this item, made for the old note.</p>}
      <div className="flex gap-2">
        <Button kind="primary" disabled={busy} onClick={save}>Save note</Button>
        <Button disabled={busy} onClick={() => { setDraft(null); clear() }}>Cancel</Button>
      </div>
      <ErrorNotice error={error} />
    </div>
  ) : (
    <>
      <NoteText text={item.outNote} quotes={quotes} />
      {item.outNoteFromPhotoCheck && <p className="text-[0.9rem] text-soft">Words were added to this note after a photo check.</p>}
    </>
  )
  return (
    <>
      <Side title="Move-out" date={view.moveOutDate} note={note} photos={<PhotoRow item={item} date="MOVE_OUT" size="review" findings={openFindings(item)} />} className="lg:col-start-2">
        <RatingText rating={item.outRating} missing={item.outStatus === 'COULD_NOT_CHECK' ? 'Couldn’t check' : 'No rating'} />
      </Side>
      <PhotoCheck
        item={item}
        inReview
        className="mt-4 border-t border-rule pt-3 short:mt-2.5 short:space-y-2 short:pt-2.5 max-lg:col-span-full lg:col-span-2 lg:col-start-1 lg:row-start-5"
        added={draft?.added ?? []}
        onAdd={add}
      />
    </>
  )
}

function Decide({ item, panel }: { item: Item; panel: RefObject<HTMLElement | null> }) {
  const { view } = useInspection()
  const { run, busy, error } = useAction()
  const [changing, setChanging] = useState(false)
  const [note, setNote] = useState(item.decision?.note ?? '')
  const { suggestion, decision } = item
  const locked = view.finalizedAt !== null
  useFocusAfter(() => (busy ? null : panel.current?.querySelector<HTMLElement>('[data-onward]') ?? panel.current), [busy, changing])

  const suggested: FinalLabel | null =
    suggestion?.status === 'SUGGESTED' ? suggestion.label
      : suggestion?.status === 'REPEATS_EXISTING' ? 'NO_NEW_ISSUE'
      : null
  const choices: FinalLabel[] = item.outcome === 'SAME' ? [...LABELS, 'NO_NEW_ISSUE'] : LABELS
  // Beside a suggestion or two readings the labels are one short row. Without them, each explains itself.
  const compact = (suggested !== null || suggestion?.status === 'READINGS_DIFFER') && !decision
  const choose = async (label: FinalLabel) => {
    if (await run(() => api.decide(item.id, label, note))) setChanging(false)
  }

  if (decision && !changing) {
    return (
      <>
        <div className="space-y-2">
          <p className="text-soft">Final label</p>
          <p className="text-[1.6rem]"><LabelTag label={decision.finalLabel} by="person" /></p>
          <p className="text-[0.95rem] text-soft">{howDecided(item)} {dateTime(decision.decidedAt)}</p>
          {decision.note && <p>Your note: {decision.note}</p>}
          {!locked && <Button kind="quiet" onClick={() => setChanging(true)}>{decision.note ? 'Change label or note' : 'Change label or add a note'}</Button>}
          {locked && <Notice>The report is final. Reopen it on the Report page to change a label.</Notice>}
        </div>
        <ErrorNotice error={error} />
      </>
    )
  }
  return (
    <>
      <SuggestionText item={item} />
      {/* The labels stay in view when long reasons make the column scroll. */}
      <fieldset disabled={busy || locked} className={`space-y-3 ${compact ? 'lg:sticky lg:-bottom-20 lg:bg-desk lg:pb-2' : ''}`}>
        <legend className="w-full bg-inherit pt-1 pb-2 text-soft short:pb-1">Your decision</legend>
        {suggested && !decision && (
          <Button kind="primary" className="min-h-13! w-full text-[1.1rem] short:min-h-11!" onClick={() => choose(suggested)}>
            {suggested === 'NO_NEW_ISSUE' ? 'Confirm: no new issue' : `Accept: ${LABEL_WORDS[suggested]}`}
          </Button>
        )}
        <div className={compact ? 'flex flex-wrap gap-2' : 'space-y-2'}>
          {choices.filter((c) => decision || c !== suggested).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={decision?.finalLabel === c}
              onClick={() => choose(c)}
              title={compact && c !== 'NO_NEW_ISSUE' ? LABEL_MEANINGS[c] : undefined}
              className={`min-h-11 rounded-ctl border border-edge bg-desk px-3 py-1.5 hover:border-ink/50 hover:bg-panel disabled:opacity-45 aria-pressed:border-act aria-pressed:bg-raised ${compact ? 'flex-1 px-2! whitespace-nowrap' : 'block w-full text-left'}`}
            >
              <span className="font-semibold">{LABEL_WORDS[c]}</span>
              {!compact && <span className="block text-[0.92rem] leading-snug text-soft">{c === 'NO_NEW_ISSUE' ? 'the note adds nothing to the move-in record' : LABEL_MEANINGS[c]}</span>}
            </button>
          ))}
        </div>
        <label className="block text-[0.95rem] text-soft">
          Note for the report (optional)
          <input value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} className="mt-1 block min-h-11 w-full rounded-ctl border border-line bg-transparent px-3 text-base text-ink" />
        </label>
        {decision && (
          <div className="flex gap-3">
            <Button kind="primary" onClick={() => choose(decision.finalLabel)}>Save note</Button>
            <Button onClick={() => { setChanging(false); setNote(decision.note) }}>Cancel</Button>
          </div>
        )}
      </fieldset>
      <ErrorNotice error={error} />
    </>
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
    if (!view.ai.available) {
      return (
        <p className="text-soft">
          AI suggestions are unavailable because no API key is set. You can still choose every label yourself. To turn
          suggestions on, set ANTHROPIC_API_KEY and start TurnCheck again.
        </p>
      )
    }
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
  const { readings } = suggestion
  const rejected = readings.reduce((sum, r) => sum + r.rejectedAnswers, 0)
  if (suggestion.status === 'READINGS_DIFFER') {
    return (
      <section aria-label={`Two readings of ${item.name}`} className="space-y-3 short:space-y-2">
        <div>
          <p className="text-[1.25rem] font-semibold">Readings differ: your call</p>
          <p className="text-soft">
            {suggestion.message}
            {rejected > 0 && <> <a className="underline" href="#/check-log">See the rejected answers</a></>}
          </p>
        </div>
        {readings.filter((r) => r.label !== null || r.status === 'NOTHING_NEW').map((r) => <OneReading key={r.number} item={item} reading={r} />)}
      </section>
    )
  }
  if (suggestion.status === 'NO_SUGGESTION' || suggestion.status === 'READING_FAILED') {
    const failed = suggestion.status === 'READING_FAILED'
    return (
      <div className="space-y-1.5">
        <p className={`text-[1.25rem] leading-snug font-semibold ${failed ? 'text-alarm' : ''}`}>{failed ? 'The reading failed: no suggestion' : 'No suggestion: needs your judgment'}</p>
        <p>{suggestion.message}</p>
        {!view.finalizedAt && !item.decision && view.ai.available && item.outNote && (
          <Button kind="quiet" disabled={busy} onClick={() => run(() => api.suggestOne(item.id))}>Ask again</Button>
        )}
        {rejected > 0 && <p><a className="underline" href="#/check-log">See the rejected answers</a></p>}
        <ErrorNotice error={error} />
      </div>
    )
  }
  const [first, second] = readings
  return (
    <div className="space-y-2.5">
      {suggestion.status === 'REPEATS_EXISTING' ? (
        <p className="text-[1.25rem] font-semibold">AI found nothing new in the note</p>
      ) : (
        <>
          <p className="text-soft">AI suggests{item.outcome === 'SAME' && ': same rating, new issue'}</p>
          <p className="text-[1.6rem]"><LabelTag label={suggestion.label!} by="ai" /></p>
        </>
      )}
      <p>{first.reason}</p>
      <p>
        <strong className="font-semibold">Two readings agree.</strong>
        {rejected > 0 && <span className="text-soft"> {count(rejected, 'answer')} failed a check on the way. <a className="underline" href="#/check-log">See why</a></span>}
      </p>
      <details className="text-[0.95rem] text-soft">
        <summary>Second reading’s reason</summary>
        <p className="mt-1">{second.reason}</p>
        <p>Its evidence: {quoted(second.quotes)}</p>
      </details>
    </div>
  )
}

const quoted = (quotes: string[]) => quotes.map((q) => `“${q}”`).join(', ')

function OneReading({ item, reading }: { item: Item; reading: Reading }) {
  return (
    <div className="space-y-1 border-t border-rule pt-2.5 short:space-y-0.5 short:pt-2">
      <p className="flex flex-wrap items-center gap-2">
        <span className="text-soft">Reading {reading.number}</span>
        {reading.label ? <LabelTag label={reading.label} by="ai" /> : <span className="font-semibold">Nothing new in the note</span>}
        {item.outcome === 'SAME' && reading.label && <span className="text-[0.95rem]">Same rating, new issue</span>}
      </p>
      <p>{reading.reason}</p>
      {reading.quotes.length > 0 && <p className="text-[0.95rem] text-soft">Its evidence: {quoted(reading.quotes)}</p>}
    </div>
  )
}
