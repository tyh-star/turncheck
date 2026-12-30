import { api } from '../api'
import { Button, Cell, Change, ErrorNotice, LabelTag, Mark, Notice, PHONE, RatingText, Sheet, UnsafeTag } from '../parts/basics'
import { Credits } from '../parts/Credits'
import { NoteText } from '../parts/NoteText'
import { PhotoRow } from '../parts/Photos'
import { allItems, hasPhotos, useAction, useInspection } from '../state'
import type { FinalLabel, Item } from '../types'
import { count, dateTime, labelCount, longDate, NOTICE, whyNotCompared } from '../words'

/** The labels here come only from decisions. A suggestion that nobody confirmed is never printed. */
export function Report() {
  const { view } = useInspection()
  const items = allItems(view)
  const final = view.finalizedAt !== null
  const changed = items
    .filter((i) => i.needsDecision && i.decision?.finalLabel !== 'NO_NEW_ISSUE')
    .sort((a, b) => Number(b.unsafe) - Number(a.unsafe))
  const cannot = items.filter((i) => i.outcome === 'CANNOT_COMPARE')
  const better = items.filter((i) => i.outcome === 'BETTER')
  const unchanged = items.filter((i) => i.outcome === 'SAME' && (!i.needsDecision || i.decision?.finalLabel === 'NO_NEW_ISSUE'))
  const withoutPhotos = unchanged.filter((i) => !hasPhotos(i))
  const open = items.filter((i) => i.outcome === null)
  const withLabel = (label: FinalLabel) => changed.filter((i) => i.decision?.finalLabel === label).length

  return (
    <>
      <Toolbar />
      <Sheet paper>
        <header className="border-b-2 border-ink pb-4">
          <div className="mb-6 flex items-center justify-between gap-4 print:mb-4">
            <p className="flex items-center gap-2 font-semibold"><Mark />TurnCheck</p>
            <p className="font-semibold">{final ? `Final report, ${dateTime(view.finalizedAt!)}` : 'Draft: not final'}</p>
          </div>
          <h1 className="text-[2.2rem]">Move-out inspection report</h1>
          <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
            <p className="text-[1.15rem] font-semibold">{view.property || 'Property not given'}</p>
            <p className="text-soft">Moved in {longDate(view.moveInDate)}. Moved out {longDate(view.moveOutDate)}.</p>
          </div>
        </header>

        <section className="py-6">
          <h2 className="text-[1.45rem]">Summary</h2>
          <p className="mt-1">
            {view.counts.entered} of {count(view.counts.items, 'item')} entered. {view.counts.worse} got worse, {view.counts.same} stayed
            the same, {view.counts.better} got better and {view.counts.cannotCompare} can’t be compared.
          </p>
          <p className="mt-1">
            {labelCount(items)}
            {changed.some((i) => i.decision) && (
              <> Normal wear: {withLabel('NORMAL_WEAR')}. Damage: {withLabel('DAMAGE')}. Maintenance: {withLabel('MAINTENANCE')}.</>
            )}
          </p>
          {changed.length > 0 && (
            <table className={`mt-4 w-full border-collapse text-left max-sm:border-t max-sm:border-ink ${PHONE.table}`}>
              <thead className={PHONE.head}>
                <tr className="border-y border-rule text-[0.92rem]">
                  <th scope="col" className="w-12 py-1.5 print:py-1 pr-3 font-semibold">No.</th>
                  <th scope="col" className="py-1.5 print:py-1 pr-3 font-semibold">Room</th>
                  <th scope="col" className="py-1.5 print:py-1 pr-3 font-semibold">Item</th>
                  <th scope="col" className="py-1.5 print:py-1 pr-3 font-semibold">Move-in</th>
                  <th scope="col" className="py-1.5 print:py-1 pr-3 font-semibold">Move-out</th>
                  <th scope="col" className="py-1.5 print:py-1 font-semibold">Label</th>
                </tr>
              </thead>
              <tbody className={PHONE.table}>
                {changed.map((i) => (
                  <tr key={i.id} className={`break-inside-avoid border-b border-rule ${PHONE.row}`}>
                    <Cell name="Item" wide className="py-1.5 print:py-1 pr-3 text-soft tabular-nums">{i.number}</Cell>
                    <Cell wide className="py-1.5 print:py-1 pr-3">{i.room}</Cell>
                    <Cell head wide className="py-1.5 print:py-1 pr-3 font-semibold">{i.name}</Cell>
                    <Cell name="Move-in" className="py-1.5 print:py-1 pr-3"><RatingText rating={i.inRating} missing="No rating" /></Cell>
                    <Cell name="Move-out" className="py-1.5 print:py-1 pr-3"><RatingText rating={i.outRating} missing="No rating" /></Cell>
                    <Cell name="Label" wide className="py-1.5 print:py-1">{i.decision ? <span className="text-[0.92rem]"><LabelTag label={i.decision.finalLabel} by="person" /></span> : 'Not decided'}{i.outcome === 'SAME' && i.decision && ' Same rating, new issue'}</Cell>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-4 font-semibold">{NOTICE}</p>
        </section>

        <Section title="What got worse or is new" items={changed} />
        <Section title="Can’t be compared" intro="A rating is missing on at least one date, so this report makes no claim about a change." items={cannot} />
        <Section title="Got better" items={better} />
        {unchanged.length > 0 && (
          <section className="border-t border-rule py-6 print:py-3">
            <h2 className="break-after-avoid text-[1.45rem]">No change</h2>
            {/* An empty list here would let a page end between the heading and the first item. */}
            {withoutPhotos.length > 0 && (
              <ul className="mt-2 space-y-3">
                {withoutPhotos.map((i) => (
                  <li key={i.id} className="break-inside-avoid">
                    <p><strong>{i.room}, {i.name}.</strong> Item {i.number}. {i.outRating} on both dates.{!i.inNote && !i.outNote && ' No notes.'}</p>
                    {(i.inNote || i.outNote) && (
                      <div className="grid grid-cols-2 gap-x-8">
                        <ShortNote date="Move-in" text={i.inNote} />
                        <ShortNote date="Move-out" text={i.outNote} />
                      </div>
                    )}
                    {i.decision?.note && <p><strong>Manager’s note:</strong> {i.decision.note}</p>}
                  </li>
                ))}
              </ul>
            )}
            {unchanged.filter(hasPhotos).map((i) => <Entry key={i.id} item={i} />)}
          </section>
        )}
        {open.length > 0 && (
          <section className="border-t border-rule py-6 print:py-3">
            <h2 className="text-[1.45rem]">Not entered yet</h2>
            <p className="mt-2">{open.map((i) => `${i.room}, ${i.name}`).join('; ')}</p>
          </section>
        )}
        {/* An item that isn't entered yet is only named here, so its photos aren't in the report. */}
        <Credits items={items.filter((i) => i.outcome !== null)} />
      </Sheet>
    </>
  )
}

function ShortNote({ date, text }: { date: string; text: string }) {
  return <p><span className="text-soft">{date} note:</span> {text ? <span className="font-serif">{text}</span> : 'none'}</p>
}

function Section({ title, intro, items }: { title: string; intro?: string; items: Item[] }) {
  if (items.length === 0) return null
  return (
    <section className="border-t border-rule pt-6 print:pt-3">
      <h2 className="break-after-avoid text-[1.45rem]">{title}</h2>
      {intro && <p className="break-after-avoid text-soft">{intro}</p>}
      {items.map((item) => <Entry key={item.id} item={item} />)}
    </section>
  )
}

/** The words on the left, the two photos beside them. On paper that fits four items on a page. */
function Entry({ item }: { item: Item }) {
  const { decision } = item
  const missing = item.outStatus === 'COULD_NOT_CHECK' ? 'Couldn’t check' : 'No rating'
  return (
    <article className="grid break-inside-avoid grid-cols-2 gap-x-4 gap-y-3 border-b border-rule py-5 last:border-b-0 sm:grid-cols-[1.15fr_1fr_1fr] print:gap-x-3 print:py-2.5">
      <div className="space-y-2.5 max-sm:col-span-2 print:space-y-1.5">
        <div>
          <h3 className="text-[1.2rem]">{item.name}{item.unsafe && <UnsafeTag />}</h3>
          <p className="text-soft">{item.room}, item {item.number}. Age at move-in: {item.age || 'not given'}{!hasPhotos(item) && '. No photos'}</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {item.needsDecision
            ? decision ? <LabelTag label={decision.finalLabel} by="person" /> : <p className="font-semibold">Label not decided</p>
            : item.outcome === 'CANNOT_COMPARE' ? <p className="font-semibold">Can’t be compared</p>
            : item.outcome === 'SAME' ? <p className="font-semibold">No change</p> : null}
          <Change from={item.inRating} to={item.outRating} />
          {item.outcome === 'SAME' && decision && decision.finalLabel !== 'NO_NEW_ISSUE' && <span>Same rating, new issue</span>}
        </div>
        {item.outcome === 'CANNOT_COMPARE' && <p>{whyNotCompared(item)}</p>}
        <div>
          <p><strong>Move-in:</strong> <RatingText rating={item.inRating} missing="No rating" /></p>
          <NoteText text={item.inNote} />
        </div>
        <div>
          <p><strong>Move-out:</strong> <RatingText rating={item.outRating} missing={missing} /></p>
          <NoteText text={item.outNote} />
        </div>
        {decision?.note && <p><strong>Manager’s note:</strong> {decision.note}</p>}
      </div>
      <PhotoRow item={item} date="MOVE_IN" size="report" />
      <PhotoRow item={item} date="MOVE_OUT" size="report" />
    </article>
  )
}

function Toolbar() {
  const { view } = useInspection()
  const { run, busy, error } = useAction()
  const final = view.finalizedAt !== null
  return (
    <div className="mx-auto max-w-[70rem] space-y-3 px-5 py-5 sm:px-0 print:hidden">
      {!final && view.photoChecks.openFindings > 0 && (
        <p>
          {count(view.photoChecks.openFindings, 'photo finding')} still open. The report doesn’t show {view.photoChecks.openFindings === 1 ? 'it' : 'them'}.{' '}
          <a className="underline" href="#/review">Look at {view.photoChecks.openFindings === 1 ? 'it' : 'them'} in Review</a>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {final ? (
          <>
            <Button kind="primary" onClick={() => window.print()}>Print or save as PDF</Button>
            <Button disabled={busy} onClick={() => run(api.reopen)}>Reopen report</Button>
            <p className="font-semibold" role="status">The report is final.</p>
          </>
        ) : (
          <>
            <Button kind="primary" disabled={busy || view.blockers.length > 0} onClick={() => run(api.finalize)}>Finalize report</Button>
            <Button onClick={() => window.print()}>Print draft</Button>
            {view.blockers.length === 0 && <p role="status">Every item is decided. The report can be finalized.</p>}
          </>
        )}
      </div>
      {!final && view.blockers.length > 0 && (
        <Notice>
          <details>
            <summary className="font-semibold">{count(view.blockers.length, 'item')} still {view.blockers.length === 1 ? 'needs' : 'need'} you before the report can be finalized</summary>
            <ul className="mt-2 list-disc pl-5">{view.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
          </details>
        </Notice>
      )}
      <ErrorNotice error={error} />
    </div>
  )
}
