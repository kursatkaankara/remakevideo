import { type ReactNode, useState } from 'react'
import type { Study } from '@shared/lesson'
import { Button, Rich } from './ui'

/** Practice questions with feedback right after each answer. */
export function SelfTest({ questions, onCards }: { questions: Study['questions']; onCards: () => void }): ReactNode {
  const [round, setRound] = useState(questions)
  const [at, setAt] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [missed, setMissed] = useState<Study['questions']>([])
  const q = round[at]
  const restart = (list: Study['questions']): void => {
    setRound(list)
    setAt(0)
    setPicked(null)
    setMissed([])
  }
  if (!questions.length) return <p className="muted">Bu ders için soru hazırlanmamış.</p>
  if (!q)
    return (
      <div className="empty">
        <h2>
          {round.length} sorudan {round.length - missed.length} doğru
        </h2>
        <p>{missed.length ? 'Yanlış yaptıklarını şimdi bir kez daha denemek, onları en çok pekiştiren adımdır.' : 'Hepsi doğru. Kartlarla birkaç gün sonra yeniden yokla.'}</p>
        <div className="row">
          {missed.length > 0 && (
            <Button kind="main" onClick={() => restart(missed)}>
              Yanlışları tekrar çöz
            </Button>
          )}
          <Button kind={missed.length ? 'plain' : 'main'} onClick={onCards}>
            Kartlara geç
          </Button>
          <Button kind="quiet" onClick={() => restart(questions)}>
            Baştan başla
          </Button>
        </div>
      </div>
    )
  return (
    <div className="selftest narrow">
      <p className="muted">
        Soru {at + 1}/{round.length}
      </p>
      <Rich as="h2" text={q.question} />
      <div className="answers">
        {q.options.map((o, i) => (
          <button
            type="button"
            key={o}
            disabled={picked !== null}
            className={picked === null ? '' : i === q.answer ? 'right' : i === picked ? 'wrong' : 'rest'}
            onClick={() => {
              setPicked(i)
              if (i !== q.answer) setMissed([...missed, q])
            }}
          >
            <i>{'ABCDE'[i]}</i>
            <Rich text={o} />
          </button>
        ))}
      </div>
      {picked !== null && (
        <div className="verdict" role="status">
          <p>
            <b className={picked === q.answer ? 'good' : 'bad'}>{picked === q.answer ? 'Doğru.' : 'Yanlış.'}</b> <Rich text={q.explanation} />
          </p>
          <Button
            kind="main"
            autoFocus
            onClick={() => {
              setPicked(null)
              setAt(at + 1)
            }}
          >
            {at + 1 < round.length ? 'Sonraki soru' : 'Sonucu gör'}
          </Button>
        </div>
      )}
    </div>
  )
}
