import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { api } from '../api'
import { Button, Change, ErrorNotice, FILLED, INKED, LabelTag, Notice, PageTitle, RatingTile, Sheet, UnsafeTag } from '../parts/basics'
import { StandInNote } from '../parts/Credits'
import { Highlighted, NoteText } from '../parts/NoteText'
import { openFindings, PhotoCheck, PHOTOS_SENT, savingClears, withWords } from '../parts/PhotoCheck'
import { PhotoRow, shapeOf } from '../parts/Photos'
import { hasPhotos, useAction, useFocusAfter, useInspection } from '../state'
import type { FinalLabel, Inspection, Item, Label, PhotoFinding, Reading } from '../types'
import { count, dateTime, LABEL_MEANINGS, LABEL_WORDS, longDate, NOTICE, whyNotCompared } from '../words'

const LABELS: Label[] = ['NORMAL_WEAR', 'DAMAGE', 'MAINTENANCE']
const undecided = (item: Item) => item.needsDecision && !item.decision

/** One item at a time: both photos, both notes, the suggestion and the decision. The list of all items is beside it. */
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

/** Unsafe items first, then room by room. In a room, the items that need a label come first. */
function groups({ rooms }: Inspection): { title: string; items: Item[] }[] {
  return [
    { title: 'Unsafe', items: rooms.flatMap((r) => r.items).filter((i) => i.unsafe) },
    ...rooms.map((r) => {
      const items = r.items.filter((i) => !i.unsafe)
      return { title: r.name, items: [...items.filter((i) => i.needsDecision), ...items.filter((i) => !i.needsDecision)] }
    }),
  ].filter((g) => g.items.length > 0)
}

function Desk() {
  const { view } = useInspection()
  const shown = groups(view)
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
    <main className="lg:grid lg:h-[calc(100dvh-3.5rem-1px)] lg:grid-cols-[18rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <List groups={shown} picked={item} pick={setPicked} />
      <Stage
        key={item.id}
        item={item}
        onward={!undecided(item) && (
          next ? <Button kind="primary" className="w-full" data-onward onClick={() => { forward.current = true; setPicked(next.id) }}>Next: {next.name}</Button>
            : view.blockers.length === 0 && <a href="#/report" data-onward className="flex min-h-11 items-center justify-center rounded-ctl bg-act font-semibold text-onact hover:brightness-90">Go to the report</a>
        )}
      />
    </main>
  )
}

/**
 * Every item, in the order a person should look at them. Beside the photos it is a list of rooms, and only the room of the
 * open item shows its items. On a phone it is one row of steps.
 */
function List({ groups, picked, pick }: { groups: { title: string; items: Item[] }[]; picked: Item; pick: (id: number) => void }) {
  const { view } = useInspection()
  const { counts } = view
  const list = useRef<HTMLElement>(null)
  useEffect(() => { list.current?.querySelector('[aria-current=true]')?.scrollIntoView?.({ inline: 'center', block: 'nearest' }) }, [picked.id])
  return (
    <div className="border-b border-rule bg-desk px-5 pt-3 pb-1 lg:flex lg:min-h-0 lg:flex-col lg:border-b-0 lg:bg-transparent lg:pt-7 lg:pr-0 lg:pb-6 lg:pl-8 short:pt-4">
      <h1 className="text-[1.05rem] lg:text-[1.35rem]">What changed</h1>
      <p className="mt-1 text-[0.95rem] text-soft">
        {counts.entered < counts.items && `${counts.entered} of ${count(counts.items, 'item')} entered. `}
        {counts.worse} got worse, {counts.same} stayed the same, {counts.better} got better and {counts.cannotCompare} can’t be compared.
      </p>
      <p role="status" className="mt-3 text-[0.95rem] font-semibold tabular-nums max-lg:mt-2 max-lg:mb-1 short:mt-2">{counts.decided} of {counts.needDecision} decided</p>
      <div aria-hidden="true" className="mt-2 h-1.5 shrink-0 overflow-hidden rounded-full bg-raised max-lg:hidden">
        <div className="h-full rounded-full bg-excellent transition-[width]" style={{ width: `${(100 * counts.decided) / Math.max(1, counts.needDecision)}%` }} />
      </div>
      <nav ref={list} aria-label="Items" className="flex gap-x-5 overflow-x-auto [scrollbar-width:none] max-lg:-mx-1.5 max-lg:px-1.5 lg:-mx-2.5 lg:mt-4 lg:block lg:min-h-0 lg:flex-1 lg:space-y-1 lg:overflow-x-visible lg:overflow-y-auto lg:[scrollbar-width:thin] short:mt-2">
        {groups.map((group) => <Room key={group.title} {...group} picked={picked} pick={pick} />)}
      </nav>
      <ForAll />
    </div>
  )
}

function Room({ title, items, picked, pick }: { title: string; items: Item[]; picked: Item; pick: (id: number) => void }) {
  const current = items.some((i) => i.id === picked.id)
  const open = current || title === 'Unsafe'
  const need = items.filter((i) => i.needsDecision)
  const decided = need.filter((i) => i.decision).length
  const missing = items.filter((i) => i.outcome === null).length
  return (
    <section aria-label={title} style={{ flexGrow: items.length }} className={`min-w-max lg:min-w-0 lg:rounded-[0.65rem] lg:p-1 ${current ? 'lg:bg-desk lg:shadow-sheet' : ''}`}>
      <h2 className="text-base font-normal tracking-normal max-lg:text-[0.85rem]">
        <button type="button" aria-expanded={open} onClick={() => pick((items.find(undecided) ?? items[0]).id)} className="flex w-full items-baseline justify-between gap-3 text-left lg:rounded-ctl lg:px-2 lg:py-[0.7dvh] lg:hover:bg-raised/60">
          <span className={`lg:font-semibold ${title === 'Unsafe' ? 'text-alarm' : 'max-lg:text-soft'}`}>{title}</span>{' '}
          <span className="text-[0.88rem] whitespace-nowrap text-soft tabular-nums max-lg:hidden">{need.length > 0 ? `${decided} of ${need.length} decided` : missing > 0 ? `${missing} not entered` : 'nothing to decide'}</span>
        </button>
      </h2>
      <div className={`flex gap-1 lg:flex-col lg:gap-0 ${open ? '' : 'lg:hidden'}`}>
        {items.map((item) => <Row key={item.id} item={item} current={item.id === picked.id} onPick={() => pick(item.id)} />)}
      </div>
    </section>
  )
}

/** What the list says about an item that needs no label. */
const NO_LABEL: Record<NonNullable<Item['outcome']>, string> = { WORSE: 'got worse', SAME: 'no change', BETTER: 'got better', CANNOT_COMPARE: 'can’t compare' }

/** One item: its label once a person has decided, and until then how its rating changed. */
function Row({ item, current, onPick }: { item: Item; current: boolean; onPick: () => void }) {
  const open = openFindings(item).length
  const label = item.decision?.finalLabel
  const state = label ? LABEL_WORDS[label] : item.needsDecision ? 'not decided' : item.outcome ? NO_LABEL[item.outcome] : 'not entered'
  return (
    <button
      type="button"
      aria-current={current}
      aria-label={`${item.room}, ${item.name}, ${state}${open > 0 ? `, ${count(open, 'place')} to look at` : ''}`}
      title={`${item.room}, ${item.name}`}
      onClick={onPick}
      className="flex h-8 min-w-6 flex-1 items-center lg:h-auto lg:min-h-[max(1.8rem,3.6dvh)] lg:w-full lg:flex-none lg:gap-2 lg:rounded-ctl lg:px-2 lg:text-left lg:text-[0.95rem] lg:hover:bg-raised/60 lg:aria-[current=true]:bg-raised"
    >
      <span aria-hidden="true" className={`block w-full rounded-full lg:hidden ${label ? FILLED[label] : item.unsafe ? 'bg-alarm' : item.needsDecision ? 'bg-edge' : 'bg-rule'} ${current ? 'h-3 outline-[3px] outline-offset-2 outline-act' : 'h-2'}`} />
      <span aria-hidden="true" className={`hidden min-w-0 flex-1 truncate lg:block ${current ? 'font-semibold' : ''}`}>{item.name}</span>
      {open > 0 && <span aria-hidden="true" className="hidden size-[1.15rem] shrink-0 rounded-full bg-ai text-center text-[0.72rem] leading-[1.15rem] font-semibold text-white lg:block">{open}</span>}
      <span aria-hidden="true" className="hidden shrink-0 text-[0.9rem] lg:block">
        {label ? <span className={INKED[label]}>{LABEL_WORDS[label]}</span> : item.needsDecision ? <Change from={item.inRating} to={item.outRating} /> : <span className="text-soft">{state}</span>}
      </span>
    </button>
  )
}

/** What the AI does for all items: how far the suggestions are, and a check of every photo. */
function ForAll() {
  const { view } = useInspection()
  const { run, busy, error } = useAction()
  const { ai, photoChecks } = view
  if (view.finalizedAt || !ai.available) return null
  return (
    <div className="text-[0.95rem] max-lg:mt-1 max-lg:mb-2 lg:mt-4 short:mt-2">
      {ai.running && <Progress what="Reading notes" {...ai} />}
      {photoChecks.running && <Progress what="Checking photos" {...photoChecks} />}
      {!ai.running && !photoChecks.running && photoChecks.waiting > 1 && (
        <button type="button" disabled={busy} title={`${PHOTOS_SENT} It says where to look, not what the label is.`} aria-label={`Check photos of ${photoChecks.waiting} items with AI`} onClick={() => run(api.checkAllPhotos)} className="text-soft underline decoration-line underline-offset-4 hover:text-ink">Check all photos with AI</button>
      )}
      <ErrorNotice error={error} />
    </div>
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

/** Two equal columns: move-in and the suggestion on the left, move-out and the decision on the right. */
const SHEET = 'grid gap-x-6 bg-desk px-5 py-4 lg:max-h-full lg:grid-cols-2 lg:gap-x-8 lg:overflow-y-auto lg:rounded-sheet lg:px-6 lg:shadow-sheet'
/**
 * The photos take the height that is left, up to the height at which the wider one fills its column, so both dates are
 * equally high. Both dates share the rows, so photos and notes line up.
 */
const PHOTO_ROWS = 'lg:h-full lg:grid-rows-[auto_auto_minmax(var(--least),calc((100cqw-5rem)/2/var(--wider)))_auto_auto_1fr]'

/** One item. On a phone the photos stay side by side until there is a finding, which needs a large photo. */
function Stage({ item, onward }: { item: Item; onward: ReactNode }) {
  const { view } = useInspection()
  const quotes = agreedQuotes(item)
  const decision = useRef<HTMLElement>(null)
  const marked = openFindings(item).length > 0
  const least = marked ? '[--least:16.5rem]' : '[--least:11rem] short:[--least:8rem]'
  return (
    <div className="lg:@container lg:min-h-0 lg:px-8 lg:py-6 short:py-4">
      <article
        aria-labelledby={`item-${item.id}`}
        style={{ '--wider': Math.min(1.5, Math.max(shapeOf(item, 'MOVE_IN'), shapeOf(item, 'MOVE_OUT'))) } as CSSProperties}
        className={`${SHEET} ${hasPhotos(item) ? `${PHOTO_ROWS} ${least}` : ''} ${marked ? '' : 'max-lg:grid-cols-2'}`}
      >
        <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 max-lg:col-span-full lg:col-span-2 lg:col-start-1 lg:row-start-1">
          <div className="flex flex-wrap items-baseline gap-x-4">
            <h2 id={`item-${item.id}`} tabIndex={-1} className="text-[1.9rem] short:text-[1.5rem]">{item.name}{item.unsafe && <UnsafeTag />}</h2>
            <p className="text-soft">{item.room}, item {item.number}. Age at move-in: <Age item={item} />{!hasPhotos(item) && '. No photos'}</p>
          </div>
          <div className="text-[0.88rem] text-soft"><StandInNote items={[item]} /></div>
        </header>
        <Side title="Move-in" date={view.moveInDate} note={<NoteText text={item.inNote} quotes={quotes} />} photos={<PhotoRow item={item} date="MOVE_IN" size="review" />} className="lg:col-start-1">
          <RatingTile rating={item.inRating} missing="No rating" />
        </Side>
        <MoveOutSide item={item} quotes={quotes} />
        <aside ref={decision} tabIndex={-1} aria-label="Decision" className="mt-4 flex flex-col gap-4 border-t border-rule pt-4 max-lg:col-span-full lg:col-span-2 lg:row-start-6 lg:grid lg:grid-cols-subgrid lg:content-start lg:items-start lg:gap-x-8 lg:gap-y-3 short:mt-2.5 short:gap-y-3 short:pt-2.5">
          {item.needsDecision ? <Decide item={item} panel={decision} />
            : item.outcome === 'CANNOT_COMPARE' ? <p><strong>Can’t be compared.</strong> {whyNotCompared(item)}</p>
            : item.outcome === null ? <p><strong>Not rated yet.</strong> Rate it on the move-out page.</p>
            : item.outcome === 'BETTER' ? <p><strong>Got better.</strong> No label needed.</p>
            : <p><strong>No change.</strong> No label needed.</p>}
          {onward && <div className="lg:col-start-2">{onward}</div>}
          <p className="text-[0.88rem] text-soft lg:col-span-2">{NOTICE}{quotes && <> <span>Underlined words are the first reading’s evidence.</span></>}</p>
        </aside>
      </article>
    </div>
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
    <div className={`mt-3 grid min-w-0 grid-cols-1 gap-y-2 short:mt-1.5 short:gap-y-1.5 max-lg:row-span-3 max-lg:grid-rows-subgrid lg:row-span-3 lg:row-start-2 lg:grid-rows-subgrid ${className}`}>
      <h3 className="flex items-center gap-x-3 text-base font-normal tracking-normal max-lg:flex-wrap max-lg:gap-x-2 max-lg:gap-y-1">
        {children}
        <span><strong className="font-semibold whitespace-nowrap">{title}</strong>{date && <span className="block text-soft max-sm:hidden">{longDate(date)}</span>}</span>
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
        <RatingTile rating={item.outRating} missing={item.outStatus === 'COULD_NOT_CHECK' ? 'Couldn’t check' : 'No rating'} />
      </Side>
      <StartCheck item={item} />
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

/** Asks the AI to look at the photos. It stands beside the move-out date, or below the notes where that is too narrow. The answer appears below the photos. */
function StartCheck({ item }: { item: Item }) {
  const { view } = useInspection()
  const { run, busy, error } = useAction()
  if (item.outPhotos.length === 0 || item.photoCheck || item.checkingPhotos || view.finalizedAt || !view.ai.available) return null
  return (
    <div className="mt-4 space-y-2 max-lg:col-span-full lg:col-start-2 lg:row-start-5 xl:row-start-2 xl:mt-3 xl:self-center xl:justify-self-end short:mt-1.5">
      <Button
        className="min-h-10! text-[0.95rem] whitespace-nowrap"
        disabled={busy}
        title={`${PHOTOS_SENT} It says where to look, not what the label is.`}
        aria-label={`Check photo of ${item.name} with AI`}
        onClick={() => run(() => api.checkPhotos(item.id))}
      >
        Check photo with AI
      </Button>
      <ErrorNotice error={error} />
    </div>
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
      <fieldset disabled={busy || locked} className="space-y-3">
        <legend className="w-full pb-2 text-soft short:pb-1">Your decision</legend>
        <div className={compact ? 'flex flex-wrap gap-2' : `grid gap-2 ${choices.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
          {suggested && !decision && (
            <Button kind="primary" className="min-h-12! text-[1.05rem] whitespace-nowrap max-lg:w-full lg:flex-[1.6] short:min-h-11!" onClick={() => choose(suggested)}>
              {suggested === 'NO_NEW_ISSUE' ? 'Confirm: no new issue' : `Accept: ${LABEL_WORDS[suggested]}`}
            </Button>
          )}
          {choices.filter((c) => decision || c !== suggested).map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={decision?.finalLabel === c}
              onClick={() => choose(c)}
              title={compact && c !== 'NO_NEW_ISSUE' ? LABEL_MEANINGS[c] : undefined}
              className={`min-h-11 rounded-ctl border border-edge bg-desk px-3 py-1.5 hover:border-ink/50 hover:bg-panel disabled:opacity-45 aria-pressed:border-act aria-pressed:bg-raised ${compact ? 'flex-1 px-2! whitespace-nowrap' : 'text-left'}`}
            >
              <span className="font-semibold">{LABEL_WORDS[c]}</span>
              {!compact && <span className="block text-[0.92rem] leading-snug text-soft">{c === 'NO_NEW_ISSUE' ? 'the note adds nothing to the move-in record' : LABEL_MEANINGS[c]}</span>}
            </button>
          ))}
        </div>
        <label className="block text-[0.95rem] text-soft lg:flex lg:items-center lg:gap-3">
          <span className="shrink-0">Note for the report (optional)</span>
          <input value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} className="block min-h-11 w-full min-w-0 rounded-ctl border border-line bg-transparent px-3 text-base text-ink max-lg:mt-1" />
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
    const open = !view.ai.running && !view.finalizedAt && !item.decision
    return (
      <div>
        {view.ai.running && <p className="text-soft">Waiting for a suggestion…</p>}
        {open && (view.ai.waiting > 1 ? (
          <>
            <Button kind="primary" className="w-full" disabled={busy} onClick={() => run(api.suggestAll)}>Suggest labels for {count(view.ai.waiting, 'item')}</Button>
            <p className="mt-2 text-[0.95rem] text-soft">The AI reads the notes of every item twice and suggests a label when both readings agree. You decide.</p>
          </>
        ) : item.outNote && (
          <Button className="w-full" disabled={busy} onClick={() => run(() => api.suggestOne(item.id))} aria-label={`Suggest a label for ${item.name}`}>Suggest a label</Button>
        ))}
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
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-soft">
          AI suggests <span className="text-[1.45rem] text-ink"><LabelTag label={suggestion.label!} by="ai" /></span>
          {item.outcome === 'SAME' && 'Same rating, new issue'}
        </p>
      )}
      <p>{first.reason}</p>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <p>
          <strong className="font-semibold">Two readings agree.</strong>
          {rejected > 0 && <span className="text-soft"> {count(rejected, 'answer')} failed a check on the way. <a className="underline" href="#/check-log">See why</a></span>}
        </p>
        <details className="text-[0.95rem] text-soft open:basis-full">
          <summary>Second reading’s reason</summary>
          <p className="mt-1">{second.reason}</p>
          <p>Its evidence: {quoted(second.quotes)}</p>
        </details>
      </div>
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
