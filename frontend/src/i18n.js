import translations from './translations.json' with { type: 'json' }

export function locale() {
  return typeof document === 'undefined' ? 'he' : document.documentElement.lang || 'he'
}

export function direction() {
  return locale() === 'en' ? 'ltr' : 'rtl'
}

export function setLocale(value) {
  document.documentElement.lang = ['en', 'ar', 'he'].includes(value) ? value : 'he'
  document.documentElement.dir = direction()
  try {
    localStorage.setItem('dosemate:language', locale())
  } catch {
    // The current session can still switch languages.
  }
}

export function t(label) {
  const lang = locale()
  if (lang === 'he' || !Object.hasOwn(translations, label)) return label
  return translations[label][lang === 'ar' ? 1 : 0]
}
