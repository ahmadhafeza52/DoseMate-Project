import { accountEndpoint } from './accountApi'
import { t } from './i18n'

const base = import.meta.env.VITE_API_BASE_URL
const endpoint = accountEndpoint(base)
const messages = {
  busy:'בודק את החיבור…',
  verified:'החיבור אומת ומזהה החשבון תואם.',
  session:'החיבור פג. יש להתחבר מחדש.',
  mismatch:'מזהה החשבון שהוחזר אינו תואם לחשבון המחובר.',
  invalid:'השרת לא החזיר מזהה חשבון תקין.',
  network:'לא ניתן לקבל תשובה מהשרת. נסו שוב.',
  configuration:'כתובת השירות אינה תקינה.',
}

export default function AccountCheck({ connection }) {
  if (!base || !connection) return null
  const {status, retry} = connection
  return <div className="account-check">
    <button type="button" className="text-button" onClick={retry} disabled={!endpoint || status==='busy'}>
      {t('בדיקת חיבור לשרת')}
    </button>
    <div role="status">{!endpoint ? t(messages.configuration) : status.startsWith('HTTP ') ?
      t('בדיקת החיבור נכשלה')+' · '+status : status && t(messages[status])}
      {status === 'verified' && ' (HTTP 200)'}
    </div>
  </div>
}
