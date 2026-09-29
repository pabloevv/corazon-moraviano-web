/** Small, versioned local drafts. Drafts are never sent to Supabase by this module. */
export type FormDraft<T> = { version: 1; savedAt: number; baseUpdatedAt: string | null; value: T }
const PREFIX = 'moravia:admin-draft:v1:'
const MAX_BYTES = 512_000

export function formDraftKey(form: string, entity = 'record', id = 'new') {
  return `${PREFIX}${encodeURIComponent(form)}:${encodeURIComponent(entity)}:${encodeURIComponent(id)}`
}

export function readFormDraft<T>(key: string): FormDraft<T> | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw || raw.length > MAX_BYTES) return null
    const draft = JSON.parse(raw) as FormDraft<T>
    return draft.version === 1 && Number.isFinite(draft.savedAt) ? draft : null
  } catch { return null }
}

export function writeFormDraft<T>(key: string, value: T, baseUpdatedAt: string | null, savedAt = Date.now()): boolean {
  try {
    const raw = JSON.stringify({ version: 1, savedAt, baseUpdatedAt, value } satisfies FormDraft<T>)
    if (raw.length > MAX_BYTES) return false
    localStorage.setItem(key, raw)
    return true
  } catch { return false }
}

export function clearFormDraft(key: string) {
  try { localStorage.removeItem(key) } catch { /* storage can be disabled */ }
}

/** A record changed since this draft began: keep the authoritative server version. */
export function isStaleFormDraft(draftRevision: string | null, serverRevision: string | null) {
  return Boolean(draftRevision && serverRevision && draftRevision !== serverRevision)
}
