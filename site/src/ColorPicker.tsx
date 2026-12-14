// Pick the colours, in the settings column: a few themes to start from, then any part on its own.
// The yarns for a part open in the same place, so the toy stays in view and nothing moves.

import { useEffect, useRef, useState } from 'react'
import { bookThemes, BOOK_SIZE, colorOf, themesFromDrawing, yarnName, YARNS, type Theme } from './colors'
import type { Choices } from './designs'
import { serverStatus, ServerError } from './online'
import { nameOf, type Toy } from './toy'

export function ColorPicker({ toy, choices, change, picture, what, auto }: {
  toy: Toy; choices: Choices; change: (c: Partial<Choices>) => void; picture: string; what: string; /** Ask for themes without waiting to be asked (a design just made). */ auto: boolean
}) {
  const [from, setFrom] = useState(0)
  const [part, setPart] = useState<string | null>(null)
  const [can, setCan] = useState(false)
  const [asking, setAsking] = useState(false)
  const [trouble, setTrouble] = useState('')
  const asked = useRef(false)
  // A new design starts in one of our themes rather than all one colour.
  const started = useRef('')
  const parts = useRef(choices.parts)
  useEffect(() => { parts.current = choices.parts })
  useEffect(() => {
    if (!auto || started.current || Object.keys(choices.parts).length) return
    const { colors } = bookThemes(toy, 1, 1)[0]
    started.current = JSON.stringify(colors)
    change({ parts: colors })
  })
  useEffect(() => { serverStatus().then((s) => setCan(s.colors)) }, [])

  const suggest = async () => {
    setAsking(true)
    setTrouble('')
    try {
      const { themes, labels } = await themesFromDrawing(toy, picture, what, choices.themes.map((t) => t.name))
      // The first one from the drawing goes straight on, unless a colour was picked meanwhile.
      const untouched = JSON.stringify(parts.current) === started.current
      change({ themes: [...themes, ...choices.themes].slice(0, 9), labels: { ...choices.labels, ...labels }, ...(auto && untouched ? { parts: themes[0].colors } : {}) })
    } catch (e) {
      setTrouble(e instanceof ServerError && e.status === 429 ? "That's all the suggestions for today. You can still pick any colour yourself." : "We couldn't get suggestions just now. Our own themes are here, and you can pick any colour.")
    }
    setFrom(0)
    setAsking(false)
  }
  useEffect(() => {
    if (!can || !auto || asked.current || choices.themes.length) return
    asked.current = true
    suggest()
  })

  const same = (t: Theme) => toy.pieces.every((p) => colorOf(choices.parts, choices.color, p) === t.colors[p.name])
  // Three at a time: the ones from the drawing first, then ours.
  const pool = [...choices.themes.filter((t) => toy.pieces.every((p) => t.colors[p.name])), ...bookThemes(toy, 0, BOOK_SIZE)]
  const show = [0, 1, 2].map((i) => pool[(from + i) % pool.length])
  const editing = toy.pieces.find((p) => p.name === part)
  const now = editing ? colorOf(choices.parts, choices.color, editing) : ''
  const paint = (hex: string) => editing && change({ parts: { ...Object.fromEntries(toy.pieces.map((p) => [p.name, colorOf(choices.parts, choices.color, p)])), [editing.name]: hex } })
  if (editing)
    return (
      <section className="colors" aria-label={`Colour for ${nameOf(editing)}`}>
        <div className="colors-head">
          <h2>{nameOf(editing)}: {yarnName(now)}</h2>
          <button className="plain" onClick={() => setPart(null)}>Done</button>
        </div>
        <div className="swatches">
          {YARNS.map((y, i) => <label key={y.id} title={y.name}><input type="radio" name="part-color" autoFocus={i === 0} aria-label={y.name} checked={now === y.hex} onChange={() => paint(y.hex)} /><i style={{ background: y.hex }} /></label>)}
        </div>
        <label className="own-color"><input type="color" value={now} onChange={(e) => paint(e.target.value)} /> Any other colour</label>
      </section>
    )
  return (
    <section className="colors" aria-label="Yarn colours">
      <div className="colors-head">
        <h2>Colours</h2>
        {asking ? <span className="soft" role="status">Looking at your drawing…</span> : can && <button className="plain" onClick={suggest}>From the drawing</button>}
        <button className="plain" onClick={() => setFrom((from + 3) % pool.length)}>{can ? 'More' : 'More themes'}</button>
      </div>
      <div className="themes" role="group" aria-label="Colour themes">
        {show.map((t, i) => (
          <button key={t.name + i} className="theme" aria-pressed={same(t)} onClick={() => change({ parts: t.colors })}>
            <span className="theme-dots" aria-hidden="true">{[...new Set(Object.values(t.colors))].slice(0, 4).map((c) => <i key={c} style={{ background: c }} />)}</span>
            <span>{t.name}</span>
          </button>
        ))}
      </div>
      {trouble && <p className="soft" role="status">{trouble}</p>}
      <div className={`part-colors${toy.pieces.length > 8 ? ' many' : ''}`} role="group" aria-label="Colour of each part">
        {toy.pieces.map((p) => {
          const c = colorOf(choices.parts, choices.color, p)
          return <button key={p.name} aria-label={`${nameOf(p)}: ${yarnName(c)}. Change`} onClick={() => setPart(p.name)}><i style={{ background: c }} aria-hidden="true" />{nameOf(p)}</button>
        })}
      </div>
    </section>
  )
}
