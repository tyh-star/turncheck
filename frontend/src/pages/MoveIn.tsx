import { useRef, useState } from 'react'
import { api } from '../api'
import { AddItem } from '../parts/AddItem'
import { Button, ErrorNotice, Notice, RATING_COLOUR, Sheet } from '../parts/basics'
import { StandInNote } from '../parts/Credits'
import { NoteText } from '../parts/NoteText'
import { PhotoEditor } from '../parts/Photos'
import { allItems, useAction, useInspection } from '../state'
import type { Item } from '../types'
import { count, longDate, RATING_WORDS } from '../words'

export function MoveIn() {
  const { view } = useInspection()
  return view.loaded ? <Record /> : <LoadFile />
}

const STEPS = [
  ['Move-in record', 'Every item with its room, age, rating and note'],
  ['Move-out entry', 'The same items again, room by room on a phone'],
  ['Review', 'What changed, with a suggested label that you confirm or change'],
  ['Report', 'Photos from both dates and the labels you chose'],
]

/** The first page. It says what is about to happen, because nothing else is on the screen yet. */
function LoadFile() {
  return (
    <Sheet>
      <div className="grid items-center gap-x-24 gap-y-12 lg:min-h-[calc(100dvh-14rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <h1 className="text-[2.6rem]">Load the move-in record</h1>
          <p className="max-w-[52ch] text-[1.1rem]">
            Choose the inspection workbook (.xlsx). TurnCheck reads its Move-in tab. A missing rating stays missing.
          </p>
          <p className="max-w-[52ch] text-[1.1rem] text-soft">The Move-out tab is not read. You enter the move-out yourself, room by room.</p>
          <div className="pt-2"><FilePicker label="Choose workbook" replace={false} /></div>
        </div>
        <ol className="border-t border-rule">
          {STEPS.map(([name, what], n) => (
            <li key={name} className="flex gap-6 border-b border-rule py-5">
              <span className="w-6 text-[1.35rem] leading-snug font-semibold tabular-nums">{n + 1}</span>
              <div>
                <h2 className="text-[1.35rem]">{name}</h2>
                <p className="mt-1 text-soft">{what}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </Sheet>
  )
}

function FilePicker({ label, replace }: { label: string; replace: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const { run, busy, error } = useAction()

  async function load(file: File | undefined) {
    if (!file) return
    const sure =
      !replace ||
      window.confirm('Load a different record? This deletes the current one, with its move-out entries, photos and decisions. This can’t be undone.')
    if (sure) await run(() => api.importMoveIn(file, replace))
    if (input.current) input.current.value = ''
  }

  return (
    <div className="space-y-3">
      <input
        ref={input}
        type="file"
        accept=".xlsx"
        className="sr-only"
        tabIndex={-1}
        aria-label="Inspection workbook"
        onChange={(e) => load(e.target.files?.[0])}
      />
      <Button kind={replace ? 'plain' : 'primary'} disabled={busy} onClick={() => input.current?.click()}>
        {busy ? 'Reading the workbook…' : label}
      </Button>
      <ErrorNotice error={error} />
    </div>
  )
}

/** All items as photos, one room after the other. The facts and the rooms stay beside them on a computer. */
function Record() {
  const { view } = useInspection()
  const [added, setAdded] = useState('')
  const locked = view.finalizedAt !== null
  const missing = allItems(view).filter((item) => item.inRating === null)

  return (
    <main className="lg:grid lg:grid-cols-[19rem_minmax(0,1fr)] lg:items-start">
      <div className="space-y-6 px-5 pt-6 lg:sticky lg:top-0 lg:max-h-dvh lg:overflow-y-auto lg:pr-2 lg:pb-6 lg:pl-8">
        <div>
          <h1 className="text-[1.35rem]">Move-in record</h1>
          <p className="mt-1">{view.property || 'Property not given'}</p>
        </div>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-1.5 text-[0.95rem]">
          <Fact name="Moved in" value={longDate(view.moveInDate)} />
          <Fact name="Moved out" value={longDate(view.moveOutDate)} />
          <Fact name="Record" value={`${count(view.counts.items, 'item')} in ${count(view.rooms.length, 'room')}`} />
        </dl>
        <a href="#/move-out" className="flex min-h-12 items-center justify-center rounded-ctl bg-act px-4 font-semibold text-onact hover:brightness-90">Start move-out entry</a>
        {missing.length > 0 && (
          <p className="text-[0.95rem]">
            <strong>{count(missing.length, 'item')} without a move-in rating:</strong>{' '}
            {missing.map((i) => `${i.room}, ${i.name}`).join('; ')}. {missing.length === 1 ? 'It' : 'They'} can’t be
            compared at move-out.
          </p>
        )}
        <StandInNote items={allItems(view)} />
        {!locked && <div className="border-t border-rule pt-5"><FilePicker label="Load a different record" replace /></div>}
      </div>

      <div className="space-y-11 px-5 pt-6 pb-12 lg:px-8">
        {added && <Notice tone="done">“{added}” was added.</Notice>}
        {locked && <Notice>The report is final. Reopen it on the Report page to make changes.</Notice>}
        {view.rooms.map((room) => (
          <section key={room.name} aria-labelledby={`room-${room.name}`}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <h2 id={`room-${room.name}`} className="text-[1.35rem]">{room.name}</h2>
              {!locked && <AddItem room={room.name} onAdded={setAdded} quiet />}
            </div>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] sm:gap-5">
              {room.items.map((item) => <Tile key={item.id} item={item} locked={locked} />)}
            </ul>
          </section>
        ))}
        {!locked && <AddItem onAdded={setAdded} />}
      </div>
    </main>
  )
}

function Tile({ item, locked }: { item: Item; locked: boolean }) {
  return (
    <li className="rounded-sheet bg-desk p-2.5 shadow-sheet">
      <PhotoEditor item={item} date="MOVE_IN" locked={locked} size="tile" />
      <div className="px-1 pb-1.5">
      <h3 className="mt-2.5 text-[1.08rem]">{item.name}</h3>
      <p className="mt-1.5 flex items-center gap-2">
        {item.inRating === null ? <span className="font-semibold">Rating missing</span> : (
          <>
            <span className={`inline-flex size-[1.55rem] items-center justify-center rounded-[0.35rem] leading-none font-semibold tabular-nums ${RATING_COLOUR[item.inRating]}`}>{item.inRating}</span>
            {RATING_WORDS[item.inRating]}
          </>
        )}
        <span className="ml-auto text-[0.9rem] whitespace-nowrap text-soft tabular-nums"><span className="max-sm:sr-only">Item </span>{item.number}</span>
      </p>
      <p className="mt-1.5 text-[0.95rem] text-soft">Age: {item.age ? item.age.replaceAll('-', '\u2011') : 'not given'}{item.addedByHand && '. Added in TurnCheck'}</p>
      {item.inNote && <div className="mt-0.5"><NoteText text={item.inNote} /></div>}
      </div>
    </li>
  )
}

function Fact({ name, value }: { name: string; value: string }) {
  return (
    <>
      <dt className="text-soft">{name}</dt>
      <dd className="font-semibold">{value}</dd>
    </>
  )
}
