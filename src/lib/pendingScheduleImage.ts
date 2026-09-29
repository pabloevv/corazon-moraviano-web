// Keep one small, private-to-this-browser upload per administrator until Supabase
// has registered it. IndexedDB preserves the File when an inactive tab is discarded.
const databaseName = 'moravia-schedule-upload-v1'
const storeName = 'pending-images'

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(storeName)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function transact<T>(userId: string, mode: IDBTransactionMode, action: (store: IDBObjectStore, finish: (value: T) => void) => void): Promise<T> {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, mode)
    const store = transaction.objectStore(storeName)
    let result: T
    action(store, value => { result = value })
    transaction.oncomplete = () => { database.close(); resolve(result) }
    transaction.onerror = () => { database.close(); reject(transaction.error) }
    transaction.onabort = () => { database.close(); reject(transaction.error) }
  })
}

export const readPendingScheduleImage = (userId: string) => transact<File | null>(userId, 'readonly', (store, finish) => {
  const request = store.get(userId)
  request.onsuccess = () => finish(request.result instanceof File ? request.result : null)
})

export const writePendingScheduleImage = (userId: string, file: File) => transact<void>(userId, 'readwrite', (store, finish) => {
  store.put(file, userId)
  finish(undefined)
})

export const clearPendingScheduleImage = (userId: string) => transact<void>(userId, 'readwrite', (store, finish) => {
  store.delete(userId)
  finish(undefined)
})
