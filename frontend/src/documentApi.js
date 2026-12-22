import { care } from './careApi'

function documentPath(treatmentId) {
  return '/treatments/' +
    encodeURIComponent(treatmentId) +
    '/documents'
}

function validateS3Url(value) {
  const url = new URL(value)

  const validHost =
    /^(?:[a-z0-9.-]+\.)?s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com$/

  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !validHost.test(url.hostname)
  ) {
    throw new Error('Invalid storage URL')
  }

  return url.href
}

export async function listDocuments(owner, treatmentId) {
  const rows = []
  let cursor = null

  do {
    const query = cursor
      ? '?cursor=' + encodeURIComponent(cursor)
      : ''

    const result = await care(
      owner,
      documentPath(treatmentId) + query
    )

    rows.push(...result.documents.map(item => ({
      id: item.documentId,
      uploaded: Date.parse(item.uploadedAt),
      remote: true,
      file: {
        name: item.filename,
        type: item.contentType,
        size: item.size
      }
    })))

    cursor = result.nextCursor
  } while (cursor)

  return rows
}

export async function uploadDocument(
  owner, treatmentId, file
) {
  if (
    file.size < 1 ||
    file.size > 10 * 1024 * 1024
  ) {
    throw new Error('File size exceeds limit')
  }

  const result = await care(
    owner,
    documentPath(treatmentId),
    'POST',
    {
      filename: file.name,
      contentType: file.type,
      size: file.size
    }
  )

  const form = new FormData()

  for (const [key, value] of Object.entries(result.fields)) {
    form.append(key, value)
  }

  form.append('file', file)

  const response = await fetch(
    validateS3Url(result.uploadUrl),
    {
      method: 'POST',
      body: form,
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(60000)
    }
  )

  if (!response.ok) {
    throw new Error('Document upload failed')
  }

  return result.documentId
}

export async function downloadDocument(
  owner, treatmentId, documentId
) {
  const result = await care(
    owner,
    documentPath(treatmentId) +
      '/' + encodeURIComponent(documentId)
  )

  return validateS3Url(result.downloadUrl)
}

export async function deleteDocument(
  owner, treatmentId, documentId
) {
  return care(
    owner,
    documentPath(treatmentId) +
      '/' + encodeURIComponent(documentId),
    'DELETE'
  )
}