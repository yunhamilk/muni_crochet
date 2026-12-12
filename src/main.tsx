import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/nunito'
import './index.css'
import App from './App.tsx'
import { initAnalytics } from './analytics.ts'

// ?demo=split: the side-by-side page used to record demo videos (src/demo/SplitDemo.tsx).
const SplitDemo = lazy(() => import('./demo/SplitDemo.tsx'))
const demo = new URLSearchParams(location.search).get('demo') === 'split'

// Count visitors, but not on any ?demo= page (those are for recording videos).
initAnalytics({ skip: new URLSearchParams(location.search).has('demo') })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {demo ? (
      <Suspense fallback={null}>
        <SplitDemo />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
)
