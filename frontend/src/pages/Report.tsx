import { api } from '../api'
import { Button, Cell, ErrorNotice, LabelTag, Notice, PHONE, RatingText, Sheet } from '../parts/basics'
import { Credits } from '../parts/Credits'
import { NoteText } from '../parts/NoteText'
import { PhotoRow } from '../parts/Photos'
import { allItems, hasPhotos, useAction, useInspection } from '../state'
import type { FinalLabel, Item } from '../types'
import { count, dateTime, LABEL_WORDS, labelCount, longDate, NOTICE, whyNotCompared } from '../words'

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
      <Sheet>
        <header className="border-b-2 border-ink pb-4">
          <p className="font-semibold">{final ? `Final report, ${dateTime(view.finalizedAt!)}` : 'Draft: not final'}</p>
          <h1 className="font-serif text-[2.1rem] leading-tight font-semibold">Move-out inspection report</h1>
          <p className="mt-1 text-[1.15rem]">{view.property || 'Property not given'}</p>
          <p>Moved in {longDate(view.moveInDate)}. Moved out {longDate(view.moveOutDate)}.</p>
        </header>

        <section className="py-6">
          <h2 className="font-serif text-[1.45rem] font-semibold">Summary</h2>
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
                <tr className="border-y border-ink text-[0.92rem]">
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
                    <Cell wide className="py-1.5 print:py-1 pr-3">{i.room}</Cell>
                    <Cell head wide className="py-1.5 print:py-1 pr-3 font-semibold">{i.name}</Cell>
                    <Cell name="Move-in" className="py-1.5 print:py-1 pr-3"><RatingText rating={i.inRating} missing="No rating" /></Cell>
                    <Cell name="Move-out" className="py-1.5 print:py-1 pr-3"><RatingText rating={i.outRating} missing="No rating" /></Cell>
                    <Cell name="Label" wide className="py-1.5 print:py-1">{i.decision ? LABEL_WORDS[i.decision.finalLabel] : 'Not decided'}{i.outcome === 'SAME' && i.decision && ' (same rating, new issue)'}</Cell>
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
          <section className="border-t-2 border-ink py-6 print:py-3">
            <h2 className="break-after-avoid font-serif text-[1.45rem] font-semibold">No change</h2>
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
          <section className="border-t-2 border-ink py-6 print:py-3">
            <h2 className="font-serif text-[1.45rem] font-semibold">Not entered yet</h2>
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
    <section className="border-t-2 border-ink pt-6 print:pt-3">
      <h2 className="break-after-avoid font-serif text-[1.45rem] font-semibold">{title}</h2>
      {intro && <p className="break-after-avoid text-soft">{intro}</p>}
      {items.map((item) => <Entry key={item.id} item={item} />)}
    </section>
  )
}

function Entry({ item }: { item: Item }) {
  const { decision } = item
  return (
    <article className="break-inside-avoid border-b border-rule py-5 last:border-b-0 print:py-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 className="font-serif text-[1.2rem] font-semibold">
          {item.room}, {item.name}
          {item.unsafe && <span className="ml-3 border-2 border-alarm px-2 font-sans text-base font-semibold text-alarm">Unsafe</span>}
        </h3>
        {item.needsDecision
          ? decision ? <p className="flex items-center gap-2">{item.outcome === 'SAME' && decision.finalLabel !== 'NO_NEW_ISSUE' && 'Same rating, new issue'} <LabelTag label={decision.finalLabel} by="person" /></p>
            : <p className="font-semibold">Label not decided</p>
          : item.outcome === 'CANNOT_COMPARE' ? <p className="font-semibold">Can’t be compared</p>
          : item.outcome === 'SAME' ? <p className="font-semibold">No change</p> : null}
      </div>
      <p className="text-soft">Item {item.number}. Age at move-in: {item.age || 'not given'}{!hasPhotos(item) && '. No photos'}</p>
      {item.outcome === 'CANNOT_COMPARE' && <p>{whyNotCompared(item)}</p>}
      <div className="mt-3 grid grid-cols-2 gap-8 print:mt-1 print:gap-6">
        <div className="space-y-2 print:space-y-1">
          <p className="flex justify-between border-b border-rule pb-1"><span className="text-soft">Move-in</span> <RatingText rating={item.inRating} missing="No rating" /></p>
          <NoteText text={item.inNote} />
          <PhotoRow item={item} date="MOVE_IN" size="report" />
        </div>
        <div className="space-y-2 print:space-y-1">
          <p className="flex justify-between border-b border-rule pb-1">
            <span className="text-soft">Move-out</span>
            <RatingText rating={item.outRating} missing={item.outStatus === 'COULD_NOT_CHECK' ? 'Couldn’t check' : 'No rating'} />
          </p>
          <NoteText text={item.outNote} />
          <PhotoRow item={item} date="MOVE_OUT" size="report" />
        </div>
      </div>
      {decision?.note && <p className="mt-3"><strong>Manager’s note:</strong> {decision.note}</p>}
    </article>
  )
}

function Toolbar() {
  const { view } = useInspection()
  const { run, busy, error } = useAction()
  const final = view.finalizedAt !== null
  return (
    <div className="mx-auto mb-4 max-w-[1180px] space-y-3 bg-paper px-5 py-4 sm:px-10 print:hidden">
      {!final && view.photoChecks.openFindings > 0 && (
        <p>
          {count(view.photoChecks.openFindings, 'photo finding')} still open. The report doesn’t show {view.photoChecks.openFindings === 1 ? 'it' : 'them'}.{' '}
          <a className="text-pen underline" href="#/review">Look at {view.photoChecks.openFindings === 1 ? 'it' : 'them'} in Review</a>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {final ? (
          <>
            <Button kind="primary" onClick={() => window.print()}>Print or save as PDF</Button>
            <Button disabled={busy} onClick={() => run(api.reopen)}>Reopen report</Button>
            <p className="font-semibold text-pen" role="status">The report is final.</p>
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
