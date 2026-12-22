import { useEffect, useState } from 'react'
import { care } from './careApi'

export default function EmailReminderSettings({ owner }) {
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!owner) return

    const controller = new AbortController()

    care(
      owner,
      '/notifications/email',
      'GET',
      undefined,
      controller.signal
    )
      .then(data => setStatus(data.status))
      .catch(() => {
        if (!controller.signal.aborted) {
          setError('לא ניתן לטעון את הגדרות המייל')
        }
      })

    return () => controller.abort()
  }, [owner])

  async function change(method) {
    setBusy(true)
    setError('')

    try {
      const result = await care(
        owner,
        '/notifications/email',
        method
      )

      setStatus(result.status)

    } catch {
      setError('עדכון הגדרות המייל נכשל')
    } finally {
      setBusy(false)
    }
  }

  const labels = {
    disabled: 'כבוי',
    pending: 'ממתין לאישור במייל',
    confirmed: 'פעיל'
  }

  if (!owner) return null

  return (
    <section className="dashboard-panel reminder-settings">
      <h2>תזכורות במייל</h2>

      <p>
        קבלו תזכורות גם כאשר האתר סגור.
      </p>

      <p role="status">
        מצב: {labels[status] ?? 'טוען...'}
      </p>

      {status === 'pending' && (
        <p>
          יש לפתוח את הודעת האישור שנשלחה למייל
          ולאשר את ההרשמה.
        </p>
      )}

      {error && <p role="alert">{error}</p>}

      {status === 'disabled' && (
        <button
          className="add-treatment-button"
          disabled={busy}
          onClick={() => change('POST')}
        >
          הפעלת תזכורות במייל
        </button>
      )}

      {(status === 'confirmed' || status === 'pending') && (
        <button
          className="text-button"
          disabled={busy}
          onClick={() => change('DELETE')}
        >
          כיבוי תזכורות במייל
        </button>
      )}

      <button
        className="text-button"
        disabled={busy}
        onClick={() => change('GET')}
      >
        רענון מצב ההרשמה
      </button>
    </section>
  )
}