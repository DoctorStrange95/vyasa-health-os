import { StrictMode, Component, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { GoogleOAuthProvider } from '@react-oauth/google'
import './index.css'
import App from './App.tsx'
import { isStaleBuildError, recoverFromStaleBuild, repairFiles } from './lib/staleBuild'

// Google OAuth Client ID — falls back to the production client ID if env var not set locally.
// This is a public OAuth client ID (not a secret — safe to have in source).
// Override via VITE_GOOGLE_CLIENT_ID in your .env file.
const GOOGLE_CLIENT_ID =
  (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ??
  '159542704035-to8f1u2vv2u4khede4t1g8cpkamk40f1.apps.googleusercontent.com';

// After a new deploy, a page file may fail to load (an older tab, or a new file
// still reaching Cloudflare's servers). Vite reports it here: repair and reload
// (see lib/staleBuild) instead of crashing.
// Not preventDefault(): then Vite would carry on as if the file had loaded and
// the page would crash on the missing code. The page loader (lazyPage) waits
// for the reload instead.
window.addEventListener('vite:preloadError', (event) => {
  recoverFromStaleBuild((event as Event & { payload?: unknown }).payload)
})

// Last-resort error boundary: show a friendly reload card instead of a white screen
class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null; recovering: boolean }> {
  state = { error: null as Error | null, recovering: false }
  static getDerivedStateFromError(error: Error) { return { error } }
  componentDidCatch(error: Error) {
    console.error('[vyasa crash]', error)
    // A page file from an older version: fetch the new version and reload, no "crashed" card.
    if (isStaleBuildError(error)) this.setState({ recovering: recoverFromStaleBuild(error) })
  }
  render() {
    if (this.state.error && this.state.recovering) {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f1f5f9', fontFamily: 'Inter, -apple-system, sans-serif' }}>
          <p style={{ fontSize: 15, fontWeight: 700, color: '#0f2040' }}>Updating Vyasa…</p>
        </div>
      )
    }
    if (this.state.error) {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f1f5f9', fontFamily: 'Inter, -apple-system, sans-serif', padding: 24 }}>
          <div style={{ background: 'white', borderRadius: 20, padding: '32px 28px', maxWidth: 400, textAlign: 'center', boxShadow: '0 8px 40px rgba(15,32,64,0.12)' }}>
            <img src="/logo.svg" alt="Vyasa" style={{ width: 48, height: 48, borderRadius: 12, margin: '0 auto 16px' }} />
            <h2 style={{ fontSize: 18, fontWeight: 800, color: '#0f2040', margin: '0 0 8px' }}>App crashed — tap to fix</h2>
            <p style={{ fontSize: 13, color: '#64748b', lineHeight: 1.6, margin: '0 0 18px' }}>
              An unexpected error occurred. Tap the button below to reload — your data is safe.
            </p>
            <button onClick={() => { const e = this.state.error; sessionStorage.clear(); void repairFiles(e).then(() => window.location.reload()) }}
              style={{ background: '#0d9488', color: 'white', border: 'none', borderRadius: 12, padding: '12px 28px', fontSize: 15, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}>
              Tap here to reload
            </button>
            {/* A short line to screenshot, so the cause can be found. */}
            <p style={{ fontSize: 11, color: '#94a3b8', margin: '16px 0 0', wordBreak: 'break-word' }}>
              {window.location.pathname} · {String(this.state.error.message || this.state.error).slice(0, 160)}
            </p>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// Tell the white-screen guard in index.html that the app started.
(window as unknown as { __vyasaStarted?: boolean }).__vyasaStarted = true
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
        <App />
      </GoogleOAuthProvider>
    </ErrorBoundary>
  </StrictMode>,
)
