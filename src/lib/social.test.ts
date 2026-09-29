import { describe, expect, it } from 'vitest';
import { getSocialPostUrl, socialCoverSources, visibleSocialPosts } from './social';

describe('editorial social feed', () => {
  it('accepts public post/reel URLs, strips tracking and rejects profiles or deceptive hosts', () => {
    expect(getSocialPostUrl('Instagram', 'https://instagram.com/reel/AbC_12-/?igsh=tracking')).toBe('https://www.instagram.com/reel/AbC_12-/');
    expect(getSocialPostUrl('Instagram', 'https://www.instagram.com/p/AbC123/')).toBe('https://www.instagram.com/p/AbC123/');
    for (const invalid of ['https://instagram.com/club/', 'https://instagram.com.attacker.test/p/AbC/', 'https://instagram.com@attacker.test/p/AbC/', 'javascript:alert(1)', 'http://instagram.com/p/AbC/']) {
      expect(getSocialPostUrl('Instagram', invalid)).toBeNull();
    }
  });
  it('never treats a reel video as a cover, and supplies a photo fallback', () => {
    expect(socialCoverSources({ media_type: 'video', thumbnail_url: null, media_url: 'https://example.com/reel.mp4' })).toEqual([]);
    expect(socialCoverSources({ media_type: 'image', thumbnail_url: 'https://example.com/cover.webp', media_url: 'https://example.com/photo.webp' })).toEqual(['https://example.com/cover.webp', 'https://example.com/photo.webp']);
    expect(socialCoverSources({ media_type: 'image', thumbnail_url: 'javascript:alert(1)', media_url: null })).toEqual([]);
  });
  it('hides drafts and unsafe links while preserving manual order with date tie-breaks', () => {
    const base = { platform: 'Instagram', post_url: 'https://instagram.com/p/AbC/', media_type: 'image', thumbnail_url: null, media_url: null, is_visible: true };
    const posts = [
      { ...base, id: 'new', display_order: 2, published_at: '2026-09-28T12:00:00Z' },
      { ...base, id: 'pinned', display_order: 0, published_at: '2026-01-01T12:00:00Z' },
      { ...base, id: 'old', display_order: 2, published_at: '2026-02-01T12:00:00Z' },
      { ...base, id: 'draft', display_order: 0, published_at: null, is_visible: false },
      { ...base, id: 'invalid', display_order: 0, published_at: null, post_url: 'javascript:alert(1)' },
    ];
    expect(visibleSocialPosts(posts).map(p => p.id)).toEqual(['pinned', 'new', 'old']);
    expect(posts[0].id).toBe('new');
  });
});
