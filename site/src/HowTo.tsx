// "How to" for one technique, one big figure at a time.

import { useState } from 'react'
import { SHOW_FIGURES, useSetting } from './app'
import { TECHNIQUES } from './figures'
import { FigureView } from './FigureView'

/** Which techniques the visitor has said they know. */
export function useKnown() {
  const [known, setKnown] = useSetting<string[]>('muni-known', [])
  return { knows: (id: string) => known.includes(id), learn: (id: string) => setKnown([...new Set([...known, id])]), forget: (id: string) => setKnown(known.filter((k) => k !== id)) }
}

export function HowTo({ id, left, onHide }: { id: string; left: boolean; /** "I know this": close it and don't open it by itself again. */ onHide?: () => void }) {
  const t = TECHNIQUES.find((x) => x.id === id)!
  const [at, setAt] = useState(0)
  const last = t.figures.length - 1
  return (
    <section className="howto" aria-label={`How to: ${t.name}`}>
      <div className="howto-head">
        <h2>{t.name}</h2>
        {onHide && <button className="plain" onClick={onHide}>Hide, I know this</button>}
      </div>
      {!SHOW_FIGURES ? (
        <ol className="howto-words">{t.figures.map((f) => <li key={f.caption}>{f.caption}</li>)}</ol>
      ) : (
        <div className="howto-one" onKeyDown={(e) => {
          if (e.key === 'ArrowRight') setAt(Math.min(last, at + 1))
          if (e.key === 'ArrowLeft') setAt(Math.max(0, at - 1))
        }}>
          <FigureView figure={t.figures[at]} left={left} />
          <p className="howto-caption" aria-live="polite"><strong>{at + 1}</strong>{t.figures[at].caption}</p>
          <div className="howto-steps">
            <button className="second" onClick={() => setAt(at - 1)} disabled={at === 0} aria-label="Previous figure">‹</button>
            <span className="dots">{t.figures.map((_, i) => <button key={i} aria-label={`Figure ${i + 1}`} aria-current={i === at} onClick={() => setAt(i)} />)}</span>
            <button className="second" onClick={() => setAt(at + 1)} disabled={at === last} aria-label="Next figure">›</button>
          </div>
        </div>
      )}
    </section>
  )
}
