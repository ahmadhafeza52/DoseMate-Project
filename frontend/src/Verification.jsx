import { useState } from 'react'
import { confirmSignUp, resendSignUpCode } from 'aws-amplify/auth'
import { t } from './i18n'

export default function Verification({ email, back }) {
  const [busy, pending] = useState(false)
  const [message, show] = useState('')
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const username = form.get('email').trim()
    const resend = event.nativeEvent.submitter?.value === 'resend'
    if (!resend && !form.get('code').trim()) return show('האימות לא הושלם')
    pending(true)
    try {
      if (resend) {
        await resendSignUpCode({ username })
        show('קוד חדש נשלח')
      } else {
        const result = await confirmSignUp({ username, confirmationCode:form.get('code').trim() })
        if (result.isSignUpComplete) back()
        else show('האימות לא הושלם')
      }
    } catch {
      show(resend ? 'שליחת הקוד נכשלה' : 'האימות נכשל. בדקו את הקוד או בקשו קוד חדש.')
    } finally { pending(false) }
  }
  return <form className="dm-box" onSubmit={submit}>
    <h1>{t('אימות חשבון')}</h1>
    <label>{t('כתובת דוא״ל')}<input defaultValue={email} type="email" name="email" dir="ltr" required/></label>
    <label>{t('קוד אימות')}<input name="code" dir="ltr" autoComplete="one-time-code" inputMode="numeric"/></label>
    {message && <p role="status">{t(message)}</p>}
    <button className="primary-button" disabled={busy}>{busy ? '…' : t('אימות חשבון')}</button>
    <button className="text-button" value="resend" disabled={busy}>{t('שליחת קוד מחדש')}</button>
    <button type="button" className="secondary-button" disabled={busy} onClick={back}>{t('חזרה להתחברות')}</button>
  </form>
}
