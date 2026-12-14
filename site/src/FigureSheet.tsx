// Development only: /__figures shows every how-to figure at once, for checking.
import { FigureView } from './FigureView'
import { TECHNIQUES } from './figures'

export default function FigureSheet() {
  return (
    <main style={{ padding: 24, background: '#fff' }}>
      {TECHNIQUES.map((t) => (
        <section key={t.id} style={{ padding: '8px 0' }}>
          <h2>{t.name}</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 16 }}>
            {t.figures.map((f, i) => <figure key={i}><FigureView figure={f} number={i + 1} /><figcaption style={{ display: 'block' }}>{f.caption}</figcaption></figure>)}
          </div>
        </section>
      ))}
    </main>
  )
}
