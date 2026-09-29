type SocialItem = {
  id: string;
  platform: string;
  post_url: string;
  media_type: string;
  media_url: string | null;
  thumbnail_url: string | null;
  published_at: string | null;
  display_order?: number;
  is_visible: boolean;
};

/** Original public post URLs only. Never embeds HTML or fetches Instagram pages. */
export function getSocialPostUrl(platform: string, value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    if (platform === 'Instagram') {
      if (host !== 'instagram.com' || !/^\/(p|reel|tv)\/[A-Za-z0-9_-]+\/?$/.test(url.pathname)) return null;
      return `https://www.instagram.com${url.pathname.replace(/\/$/, '')}/`;
    }
    if (platform === 'Facebook' && !['facebook.com', 'm.facebook.com', 'fb.watch'].includes(host)) return null;
    if (platform === 'YouTube' && !['youtube.com', 'm.youtube.com', 'youtu.be'].includes(host)) return null;
    if (!['Facebook', 'YouTube'].includes(platform) || url.pathname === '/') return null;
    return url.href;
  } catch { return null; }
}

export function socialCoverSources(post: Pick<SocialItem, 'media_type' | 'thumbnail_url' | 'media_url'>): string[] {
  // A video URL is not an image. Reels/carousels use the club's optional cover.
  return [...new Set([post.thumbnail_url, ...(post.media_type === 'image' ? [post.media_url] : [])]
    .filter((value): value is string => {
      if (!value) return false;
      try { return new URL(value).protocol === 'https:'; } catch { return false; }
    }))];
}

export function visibleSocialPosts<T extends SocialItem>(posts: T[]): T[] {
  return posts.filter(post => post.is_visible && getSocialPostUrl(post.platform, post.post_url))
    .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)
      || (Date.parse(b.published_at ?? '') || 0) - (Date.parse(a.published_at ?? '') || 0)
      || a.id.localeCompare(b.id));
}

export const socialFormatLabel = (mediaType: string) => mediaType === 'carousel' ? 'Carrusel' : mediaType === 'video' ? 'Reel / video' : 'Fotografía';
