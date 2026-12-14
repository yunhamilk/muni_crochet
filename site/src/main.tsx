import { lazy, StrictMode, Suspense, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/zen-maru-gothic/latin-700.css'
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css'
import './styles.css'
import { initAnalytics, trackPageview } from '../../src/analytics'
import { onPage, pretend, SAMPLE_CODE, SHOP_OPEN, TEST_MENU, tidyCode, usePath, type Pretend } from './app'
import { DesignPage, Missing } from './Design'
import { exampleById } from './examples'
import { FollowPage } from './FollowPage'
import { Help } from './Help'
import { Owner } from './Owner'
import { PatternPage } from './PatternPage'
import { Home } from './Home'
import { Link, MyDesigns, OpenByCode, YarnBall } from './parts'

const Stills = import.meta.env.DEV ? lazy(() => import('./Stills')) : null
const FigureSheet = import.meta.env.DEV ? lazy(() => import('./FigureSheet')) : null

function Page() {
  const [, page, id = ''] = usePath().split('/')
  if (!page) return <Home />
  if (page === 'help') return <Help />
  if (page === 'owner') return <Owner />
  if (page === 'example' && exampleById(id)) return <DesignPage key={id} id={id} example={exampleById(id)} />
  if (page === 'design' && id) return <DesignPage key={id} id={tidyCode(id)} />
  if (page === 'follow' && id) return <FollowPage key={id} id={exampleById(id) ? id : tidyCode(id)} isExample={!!exampleById(id)} />
  if (page === 'pattern' && id) return <PatternPage key={id} id={exampleById(id) ? id : tidyCode(id)} isExample={!!exampleById(id)} />
  return <Missing />
}

function App() {
  const path = usePath()
  const dialog = useRef<HTMLDialogElement>(null)
  const [opened, setOpened] = useState(0)
  if (Stills && path.startsWith('/__still/')) return <Suspense><Stills id={path.split('/')[2]} /></Suspense>
  if (FigureSheet && path === '/__figures') return <Suspense><FigureSheet /></Suspense>
  // Making fills the screen: no header or footer around it.
  const full = path.startsWith('/follow/')
  return (
    <>
      {!full && <header>
        <div className="wrap">
          <Link to="/" className="brand"><YarnBall />Muni Crochet</Link>
          <nav aria-label="Main">
            <Link to="/#examples">Examples</Link>
            <Link to="/#free">What's free</Link>
            <Link to="/help">Help</Link>
          </nav>
          <button className="second" onClick={() => { setOpened(opened + 1); dialog.current?.showModal() }}>Open my design</button>
        </div>
      </header>}
      <Page />
      {!full && <footer><div className="wrap"><span>Muni Crochet</span><Link to="/help">Help and privacy</Link></div></footer>}
      <dialog ref={dialog} aria-labelledby="open-title">
        <div className="form-head"><h2 id="open-title">Open my design</h2><button className="plain" onClick={() => dialog.current?.close()}>Close</button></div>
        <OpenByCode onOpen={() => dialog.current?.close()} />
        <MyDesigns key={opened} onOpen={() => dialog.current?.close()} />
        <details><summary>Forgot your code?</summary><p>Your code is in the address of your design page{SHOP_OPEN && ', and in your Etsy order if you bought the pattern'}. On the device where you made it, it's in the list above.</p></details>
      </dialog>
      {TEST_MENU && <TestMenu />}
    </>
  )
}

/** For the owner: show every situation without needing the real thing to happen. Not on the public site. */
function TestMenu() {
  const now = pretend.use()
  const pick = <K extends keyof Pretend>(key: K, label: string, options: [Pretend[K], string][]) => (
    <label>{label}
      <select value={now[key]} onChange={(e) => pretend.set({ ...now, [key]: e.target.value as Pretend[K] })}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  )
  return (
    <details className="test-menu">
      <summary>Test menu</summary>
      {pick('ai', 'After an upload', [['real', 'Really ask the AI'], ['limit', 'AI tries used up'], ['toomany', 'Over 10 a day'], ['off', 'AI service is off'], ['messy', 'Pieces come out messy']])}
      {pick('design', 'Design page', [['preview', 'Free preview'], ['waiting', 'Saved, waiting for us'], ['ordered', 'Ordered'], ['ready', 'Pattern ready']])}
      <Link to={`/design/${SAMPLE_CODE}`}>Go to the design page</Link>
    </details>
  )
}

// Count visits (only where VITE_UMAMI_WEBSITE_ID is set, as on the live site).
initAnalytics()
onPage(trackPageview)

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
