import { useState } from 'react'
import { signUp } from 'aws-amplify/auth'
import { t } from './i18n'

export default function Registration({ back, verify }) {
  const [busy, pending] = useState(false)
  const [error, show] = useState('')
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    const username = form.get('email').trim()
    const name = form.get('name').trim()
    if (!name) return show('יש להזין שם מלא')
    pending(true)
    try {
      const result = await signUp({
        username, password:form.get('password'),
        options:{ userAttributes:{ email:username, name } },
      })
      if (result.isSignUpComplete) back()
      else verify(username)
    } catch (error) {
      show(error.name === 'InvalidPasswordException' ? 'הסיסמה לא עומדת בדרישות החשבון' : 'ההרשמה נכשלה. ניתן לנסות שוב או לעבור לאימות חשבון קיים.')
    } finally { pending(false) }
  }
  return <form className="dm-box" onSubmit={submit}>
    <h1>{t('הרשמה')}</h1>
    <label>{t('שם מלא')}<input name="name" required autoComplete="name" maxLength={120}/></label>
    <label>{t('כתובת דוא״ל')}<input name="email" required dir="ltr" type="email" autoComplete="email"/></label>
    <label>{t('סיסמה')}<input name="password" required dir="ltr" type="password" autoComplete="new-password"/></label>
    {error && <p role="alert">{t(error)}</p>}
    <button className="primary-button" disabled={busy}>{busy ? '…' : t('הרשמה')}</button>
    <button type="button" className="text-button" disabled={busy} onClick={() => verify('')}>{t('אימות חשבון')}</button>
    <button type="button" className="secondary-button" disabled={busy} onClick={back}>{t('חזרה להתחברות')}</button>
  </form>
}
