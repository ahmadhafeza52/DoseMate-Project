import { fetchAuthSession } from 'aws-amplify/auth'
import { care } from './careApi'

export async function searchMedicationNames(query, signal) {
  const value = query.trim()

  if (value.length < 2) return []

  const session = await fetchAuthSession()
  const owner = session.tokens?.idToken?.payload?.sub

  const result = await care(
    owner,
    '/medications?q=' + encodeURIComponent(value),
    'GET',
    undefined,
    signal
  )

  return result.medications.map(item => item.name)
}