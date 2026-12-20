
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './Dashboard.css'
import './amplifyConfig.js'
import App from './App.jsx'
// Keep responsive and dark overrides last even when Dashboard is loaded on demand.
import './Workspace.css'
import './Features.css'
import './History.css'
import './Notifications.css'
import './TreatmentDetails.css'
import './Inventory.css'
import './Activity.css'
import './DashboardDialogs.css'
import './Layout.css'
import './Theme.css'
import './Glass.css'
import { setLocale } from './i18n'

try {
  setLocale(localStorage.getItem('dosemate:language'))
  if (localStorage.getItem('dosemate:theme') === 'dark') {
    document.documentElement.dataset.theme = 'dark'
  }
} catch {
  // The toggle still works when browser storage is blocked.
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
