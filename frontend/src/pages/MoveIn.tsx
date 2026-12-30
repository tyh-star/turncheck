import { useRef, useState } from 'react'
import { api } from '../api'
import { AddItem } from '../parts/AddItem'
import { Button, Cell, ErrorNotice, Notice, PageTitle, PHONE, RatingText, Sheet } from '../parts/basics'
import { StandInNote } from '../parts/Credits'
import { NoteText } from '../parts/NoteText'
import { PhotoEditor } from '../parts/Photos'
import { allItems, useAction, useInspection } from '../state'
import { count, longDate } from '../words'

export function MoveIn() {
  const { view } = useInspection()
  return view.loaded ? <Record /> : <LoadFile />
}

function LoadFile() {
  return (
    <Sheet>
      <PageTitle>Load the move-in record</PageTitle>
      <div className="max-w-[62ch] space-y-5">
        <p>
          Choose the inspection workbook (.xlsx). TurnCheck reads its Move-in tab: every item, with its room, age,
          rating and note. A missing rating stays missing.
        </p>
        <p>The Move-out tab is not read. You enter the move-out yourself, room by room.</p>
        <FilePicker label="Choose workbook" replace={false} />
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

function Record() {
  const { view } = useInspection()
  const [added, setAdded] = useState('')
  const locked = view.finalizedAt !== null
  const missing = allItems(view).filter((item) => item.inRating === null)

  return (
    <Sheet>
      <PageTitle
        aside={<a href="#/move-out" className="inline-flex min-h-11 items-center rounded-[3px] bg-pen px-4 font-semibold text-white hover:bg-pen-dark">Start move-out entry</a>}
      >
        Move-in record
      </PageTitle>
      <dl className="mb-6 flex flex-wrap gap-x-10 gap-y-2">
        <Fact name="Property" value={view.property || 'Not given'} />
        <Fact name="Moved in" value={longDate(view.moveInDate)} />
        <Fact name="Moved out" value={longDate(view.moveOutDate)} />
        <Fact name="Record" value={`${count(view.counts.items, 'item')} in ${count(view.rooms.length, 'room')}`} />
      </dl>
      <div className="mb-8 space-y-3">
        {missing.length > 0 && (
          <Notice>
            <p>
              <strong>{count(missing.length, 'item')} without a move-in rating:</strong>{' '}
              {missing.map((i) => `${i.room}, ${i.name}`).join('; ')}. {missing.length === 1 ? 'It' : 'They'} can’t be
              compared at move-out.
            </p>
          </Notice>
        )}
        <StandInNote items={allItems(view)} />
        {added && <Notice tone="done">“{added}” was added.</Notice>}
        {locked && <Notice>The report is final. Reopen it on the Report page to make changes.</Notice>}
      </div>

      <div className="space-y-10">
        {view.rooms.map((room) => (
          <section key={room.name} aria-labelledby={`room-${room.name}`}>
            <h2 id={`room-${room.name}`} className="font-serif text-[1.45rem] font-semibold">{room.name}</h2>
            <div className="sm:overflow-x-auto">
              <table className={`mt-1 w-full border-collapse text-left align-top max-sm:border-t max-sm:border-ink sm:min-w-[760px] sm:table-fixed ${PHONE.table}`}>
                <thead className={PHONE.head}>
                  <tr className="border-y border-ink text-[0.9rem]">
                    <th scope="col" className="w-10 py-1.5 font-semibold">No.</th>
                    <th scope="col" className="w-[19%] py-1.5 pr-3 font-semibold">What to check</th>
                    <th scope="col" className="w-[15%] py-1.5 pr-3 font-semibold">Age at move-in</th>
                    <th scope="col" className="w-[12%] py-1.5 pr-3 font-semibold">Rating</th>
                    <th scope="col" className="py-1.5 pr-3 font-semibold">Note</th>
                    <th scope="col" className="w-[27%] py-1.5 font-semibold">Move-in photos</th>
                  </tr>
                </thead>
                <tbody className={PHONE.table}>
                  {room.items.map((item) => (
                    <tr key={item.id} className={`border-b border-rule align-top ${PHONE.row}`}>
                      <Cell name="Item" className="py-3 text-soft tabular-nums" wide>{item.number}</Cell>
                      <Cell head wide className="py-3 pr-3 font-semibold">
                        {item.name}
                        {item.addedByHand && <span className="block text-[0.88rem] font-normal text-soft">Added in TurnCheck</span>}
                      </Cell>
                      <Cell name="Age at move-in" wide className="py-3 pr-3">{item.age || <span className="text-soft">Not given</span>}</Cell>
                      <Cell name="Rating" wide className="py-3 pr-3"><RatingText rating={item.inRating} missing="Missing" /></Cell>
                      <Cell wide className="py-3 pr-3"><NoteText text={item.inNote} /></Cell>
                      <Cell wide className="py-3 max-sm:pt-1.5!"><PhotoEditor item={item} date="MOVE_IN" locked={locked} /></Cell>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!locked && <div className="mt-3"><AddItem room={room.name} onAdded={setAdded} /></div>}
          </section>
        ))}
      </div>

      {!locked && (
        <div className="mt-12 flex flex-wrap items-start gap-4 border-t border-rule pt-6">
          <AddItem onAdded={setAdded} />
          <FilePicker label="Load a different record" replace />
        </div>
      )}
    </Sheet>
  )
}

function Fact({ name, value }: { name: string; value: string }) {
  return (
    <div>
      <dt className="text-[0.9rem] text-soft">{name}</dt>
      <dd className="font-semibold">{value}</dd>
    </div>
  )
}
