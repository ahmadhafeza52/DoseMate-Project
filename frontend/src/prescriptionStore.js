import {
  listDocuments,
  uploadDocument,
  deleteDocument
} from './documentApi'


function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('dosemate-demo-prescriptions', 1)
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('files', {
        keyPath: ['account', 'treatmentId', 'id'],
      })
      store.createIndex('owner', ['account', 'treatmentId'])
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function localPrescriptionFiles(account, treatmentId, changes = {}) {
  // In temporary sessions keep attachments only for the lifetime of this dashboard.
  if (account instanceof Map) {
    const rows = (account.get(treatmentId) ?? []).filter(row => row.id !== changes.removeId)
    for (const file of changes.additions ?? []) rows.unshift({file,id:crypto.randomUUID(),uploaded:Date.now()})
    account.set(treatmentId, rows)
    return rows
  }
  const db = await openDatabase()
  try {
    return await new Promise((resolve, reject) => {
      const { additions, removeId } = changes
      const tx = db.transaction('files', additions || removeId ? 'readwrite' : 'readonly')
      const store = tx.objectStore('files')
      tx.onabort = () => reject(tx.error)
      for (const file of additions ?? []) {
        store.add({ account, treatmentId, id: crypto.randomUUID(), file, uploaded: Date.now() })
      }
      if (removeId) store.delete([account, treatmentId, removeId])
      const list = store.index('owner').getAll([account, treatmentId])
      tx.oncomplete = () => resolve(list.result.sort((a, b) => b.uploaded - a.uploaded))
    })
  } finally {
    db.close()
  }
}
export async function prescriptionFiles(
  account,
  treatmentId,
  changes = {},
  owner = null
) {
  if (!owner) {
    return localPrescriptionFiles(
      account, treatmentId, changes
    )
  }

  let localFiles = await localPrescriptionFiles(
    account, treatmentId
  )

  if (changes.removeId) {
    if (localFiles.some(row => row.id === changes.removeId)) {
      localFiles = await localPrescriptionFiles(
        account,
        treatmentId,
        { removeId: changes.removeId }
      )
    } else {
      await deleteDocument(
        owner,
        treatmentId,
        changes.removeId
      )
    }
  }

  for (const file of changes.additions ?? []) {
    await uploadDocument(owner, treatmentId, file)
  }

  const remoteFiles = await listDocuments(
    owner, treatmentId
  )

  return [...remoteFiles, ...localFiles]
    .sort((a, b) => b.uploaded - a.uploaded)
}
