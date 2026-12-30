import { useId, useState, type FormEvent } from 'react'
import { api } from '../api'
import { useAction } from '../state'
import { RATING_WORDS } from '../words'
import { Button, ErrorNotice } from './basics'

const FIELD = 'mt-1 block w-full min-h-11 rounded-ctl border border-line bg-transparent px-3 py-2'

/** Adds an item to a room. Without a room, the form also asks for the name of a new one. */
export function AddItem({ room, onAdded, quiet = false }: { room?: string; onAdded?: (name: string) => void; quiet?: boolean }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const { run, busy, error, clear } = useAction()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const text = (name: string) => String(data.get(name) ?? '')
    const added = await run(() =>
      api.addItem({
        room: room ?? text('room'),
        name: text('name'),
        age: text('age'),
        rating: text('rating') ? Number(text('rating')) : null,
        note: text('note'),
      }),
    )
    if (added) {
      setOpen(false)
      onAdded?.(text('name'))
    }
  }

  if (!open) {
    return (
      <Button kind={quiet ? 'quiet' : 'plain'} className={quiet ? 'min-h-9! text-[0.95rem]' : ''} onClick={() => { clear(); setOpen(true) }}>
        {room ? `Add an item to ${room}` : 'Add an item in a new room'}
      </Button>
    )
  }
  return (
    <form onSubmit={submit} className="w-full space-y-4 rounded-ctl bg-panel p-5" aria-label={room ? `Add an item to ${room}` : 'Add an item in a new room'}>
      <h3 className="text-xl font-semibold">{room ? `New item in ${room}` : 'New item in a new room'}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        {!room && (
          <label htmlFor={id + 'room'} className="font-semibold">
            Room
            <input id={id + 'room'} name="room" required maxLength={200} autoFocus className={FIELD} />
          </label>
        )}
        <label htmlFor={id + 'name'} className="font-semibold">
          What to check
          <input id={id + 'name'} name="name" required maxLength={300} autoFocus={!!room} className={FIELD} />
        </label>
        <label htmlFor={id + 'age'} className="font-semibold">
          Age at move-in <span className="font-normal text-soft">(optional)</span>
          <input id={id + 'age'} name="age" maxLength={300} placeholder="For example, 3 years" className={FIELD} />
        </label>
        <label htmlFor={id + 'rating'} className="font-semibold">
          Move-in rating
          <select id={id + 'rating'} name="rating" defaultValue="" className={FIELD}>
            <option value="">Missing: can’t be compared</option>
            {[5, 4, 3, 2, 1].map((r) => (
              <option key={r} value={r}>{r} {RATING_WORDS[r]}</option>
            ))}
          </select>
        </label>
        <label htmlFor={id + 'note'} className="font-semibold">
          Move-in note <span className="font-normal text-soft">(optional)</span>
          <input id={id + 'note'} name="note" maxLength={2000} className={FIELD} />
        </label>
      </div>
      <ErrorNotice error={error} />
      <div className="flex gap-3">
        <Button type="submit" kind="primary" disabled={busy}>{busy ? 'Adding…' : 'Add item'}</Button>
        <Button onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  )
}
