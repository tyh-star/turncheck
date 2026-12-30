/** The two forms an answer can have. A rejected answer can also have neither, so nothing here is taken for granted. */
type Fields = Record<string, unknown>
const isObject = (v: unknown): v is Fields => typeof v === 'object' && v !== null && !Array.isArray(v)
const isText = (v: unknown): v is string => typeof v === 'string' && v !== ''

const LABELS: Record<string, string> = {
  normal_wear: 'Normal wear', damage: 'Damage', maintenance: 'Maintenance', none: 'none, because it found nothing new',
}
const VIEWS: Record<string, string> = {
  same_spot: 'It says that both photos show the same spot.',
  different_spot: 'It can’t tell that both photos show the same spot.',
  no_move_in_photo: 'There is no move-in photo to compare with.',
}

function read(raw: unknown): Fields | null {
  if (typeof raw !== 'string') return isObject(raw) ? raw : null
  try {
    const answer: unknown = JSON.parse(raw)
    return isObject(answer) ? answer : null
  } catch {
    return null
  }
}

/** What the AI answered in plain words. The text exactly as it came back is one click away. */
export function AiAnswer({ raw }: { raw: unknown }) {
  const answer = read(raw)
  return (
    <div className="space-y-2">
      {answer && Array.isArray(answer.findings) ? <Places answer={answer} findings={answer.findings.filter(isObject)} />
        : answer && isText(answer.label) ? <Label answer={answer} label={answer.label} />
        : <p>This answer doesn’t have the form that was asked for.</p>}
      <details>
        <summary className="w-fit text-pen">Show the raw answer</summary>
        <pre className="mt-2 border border-rule bg-tint p-3 text-[0.88rem] whitespace-pre-wrap [overflow-wrap:anywhere]">
          {typeof raw === 'string' ? raw : JSON.stringify(raw, null, 2)}
        </pre>
      </details>
    </div>
  )
}

function Label({ answer, label }: { answer: Fields; label: string }) {
  const quotes = Array.isArray(answer.quotes) ? answer.quotes.filter(isText) : []
  return (
    <>
      <p><span className="text-soft">Label:</span> <strong>{LABELS[label] ?? `“${label}”`}</strong></p>
      {isText(answer.reason) && <p><span className="text-soft">Reason:</span> {answer.reason}</p>}
      {quotes.length > 0 && <p><span className="text-soft">Quoted words:</span> <span className="font-serif">{quotes.map((q) => `“${q}”`).join(', ')}</span></p>}
    </>
  )
}

function Places({ answer, findings }: { answer: Fields; findings: Fields[] }) {
  return (
    <>
      {isText(answer.view) && VIEWS[answer.view] && <p>{VIEWS[answer.view]}</p>}
      {findings.length === 0 ? <p>It pointed to no place.</p> : (
        <ol className="list-decimal space-y-1.5 pl-5">
          {findings.map((f, n) => (
            <li key={n}>
              <strong>{isText(f.seen) ? f.seen : 'It didn’t say what it saw.'}</strong>
              {isText(f.photo) && !/_1$/.test(f.photo) && <span className="text-soft"> (photo {f.photo.match(/\d+$/)?.[0]})</span>}
              {isText(f.check) && <> <span className="text-soft">Check:</span> {f.check}</>}
              {isText(f.note_quote) && <> <span className="text-soft">Quoted from the note:</span> <span className="font-serif">“{f.note_quote}”</span></>}
            </li>
          ))}
        </ol>
      )}
    </>
  )
}
