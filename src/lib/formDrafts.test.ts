import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearFormDraft, formDraftKey, isStaleFormDraft, readFormDraft, writeFormDraft } from './formDrafts'

describe('admin form drafts', () => {
  beforeEach(() => {
    const values = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    })
  })

  it('keeps different forms and records isolated and restores across remounts', () => {
    const match = formDraftKey('matches', 'matches', 'record-1')
    const event = formDraftKey('events', 'events', 'record-1')
    writeFormDraft(match, { opponent_name: 'Codela B', venue_id: 'venue-2' }, '2026-09-28T09:00:00Z', 42)
    expect(readFormDraft<typeof value>(match)).toEqual({ version: 1, savedAt: 42, baseUpdatedAt: '2026-09-28T09:00:00Z', value })
    expect(readFormDraft(event)).toBeNull()
    expect(readFormDraft(formDraftKey('matches', 'matches', 'record-2'))).toBeNull()
  })

  it('does not restore a draft over a newer server record and clears only when asked', () => {
    const key = formDraftKey('news', 'news', 'record-1')
    writeFormDraft(key, { title: 'unfinished edit' }, 'old-revision', 10)
    const draft = readFormDraft(key)!
    expect(isStaleFormDraft(draft.baseUpdatedAt, 'new-revision')).toBe(true)
    expect(isStaleFormDraft(draft.baseUpdatedAt, 'old-revision')).toBe(false)
    expect(isStaleFormDraft(null, 'new-revision')).toBe(false)
    expect(readFormDraft(key)).not.toBeNull()
    clearFormDraft(key)
    expect(readFormDraft(key)).toBeNull()
  })
})

const value = { opponent_name: 'Codela B', venue_id: 'venue-2' }
