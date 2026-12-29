import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import maplibregl from 'maplibre-gl'
import './index.css'
import 'virtual:theme.css'
import './theme/quiet.css'
import './theme/quiet-yours.css'
import './theme/quiet-menu.css'
import './theme/quiet-card.css'
import './theme/quiet-bar.css'
import App from './App.tsx'
import { useTheme, applyThemeAttrs } from './store/theme'
import { useTextSize, applyTextSize } from './store/text-size'
import { adoptLinkScenario } from './hooks/useShareLink'
import { siteBase } from './lib/globe/basemap'

// Reconcile the static <html data-theme/data-color> shipped in index.html with
// the URL/localStorage-derived initial theme, before first render.
applyThemeAttrs(useTheme.getState().theme, useTheme.getState().color)
// The saved text size goes on the root before the first render, so the first measure of the
// bottom stack is at the right scale.
applyTextSize(useTextSize.getState().size)
// A share link names its scenario: make it this browser's choice before any data is read.
adoptLinkScenario()
// Without this helper the map draws Arabic and Hebrew place names with their letters apart and in
// reverse order. The map loads it when the first such name comes into sight.
void maplibregl.setRTLTextPlugin(`${siteBase()}basemap/mapbox-gl-rtl-text.js`, true)

async function boot(): Promise<void> {
  const root = document.getElementById('root')!
  // The env test is written inline (not through lib/build-flags) so Vite replaces it at
  // build time and drops this branch, and the adapter chunk, from the live app.
  if (import.meta.env.VITE_STATIC === '1') {
    // No backend in a static build: answer /api/* from the exported files.
    try {
      const { installStaticApi } = await import('./lib/static-api')
      await installStaticApi({ base: import.meta.env.BASE_URL })
    } catch (err) {
      // Say what failed. A blank page would hide a missing export. The cause goes to the console.
      console.error(err)
      root.textContent = 'The data did not load.'
      return
    }
  }
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

void boot()
