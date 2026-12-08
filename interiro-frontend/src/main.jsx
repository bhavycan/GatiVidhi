import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import { SplashScreen } from '@capacitor/splash-screen'
import { StatusBar, Style } from '@capacitor/status-bar'
import './lib/http.js'
import 'remixicon/fonts/remixicon.css'
import './index.css'
import App from './App.jsx'
import { PopcardProvider } from './context/PopCardContext.jsx'
import { initPush } from './lib/push.js'
import { initBackButton } from './lib/backButton.js'

// No-ops in the browser; only meaningful inside the Capacitor app.
SplashScreen.hide().catch(() => {})
StatusBar.setStyle({ style: Style.Light }).catch(() => {})

// index.html shows an "update WebView" message instead on browsers too old for the styles.
if (!window.__outdatedWebView) {
  initPush()
  initBackButton()
  createRoot(document.getElementById('root')).render(
    <HashRouter>
      <PopcardProvider>
        <App />
      </PopcardProvider>
    </HashRouter>
  )
}
