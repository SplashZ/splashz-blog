import { getCollection, type CollectionEntry } from 'astro:content';

export type BlogPost = CollectionEntry<'blog'>;

export interface ReadingStats {
  words: number;
  minutes: number;
}

/**
 * 从文章条目生成稳定、简洁的 URL slug。
 * 例如 src/content/blog/2026/vps-setup-mobaxterm-sui-guide/index.md -> vps-setup-mobaxterm-sui-guide
 */
export function getPostSlug(post: BlogPost): string {
  if (post.data.slug) {
    return post.data.slug.replace(/^\/+|\/+$/g, '');
  }
  const normalized = post.id
    .replace(/\\/g, '/')
    .replace(/\/index\.(md|mdx)$/i, '')
    .replace(/\.(md|mdx)$/i, '')
    .replace(/\/index$/i, '');

  const segments = normalized.split('/').filter(Boolean);
  return segments[segments.length - 1] || normalized;
}

export async function getPublishedPosts(): Promise<BlogPost[]> {
  const posts = await getCollection('blog', ({ data }) => {
    return import.meta.env.PROD ? !data.draft : true;
  });

  return posts.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

export function formatDate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDateCN(date: Date): string {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + 1;
  const day = date.getUTCDate();
  return `${year} 年 ${month} 月 ${day} 日`;
}

/**
 * 统计中英文混排字数与预计阅读时长。
 */
export function getReadingStats(markdownBody: string | undefined): ReadingStats {
  if (!markdownBody) {
    return { words: 0, minutes: 1 };
  }

  const cleaned = markdownBody
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/[#>*_~\-|]/g, ' ');

  const cjkMatches = cleaned.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || [];
  const latinMatches = cleaned
    .replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, ' ')
    .match(/[A-Za-z0-9]+/g) || [];

  const cjkCount = cjkMatches.length;
  const latinCount = latinMatches.length;
  const totalWords = cjkCount + latinCount;

  // 中文按 350 字/分，英文按 220 词/分估算
  const minutes = Math.max(1, Math.ceil(cjkCount / 350 + latinCount / 220));
  return { words: totalWords, minutes };
}

/**
 * 若未写 description，则优先截取 <!-- more --> 之前的文字作为摘要。
 */
export function getPostExcerpt(post: BlogPost, maxLength = 150): string {
  if (post.data.description?.trim()) {
    return post.data.description.trim();
  }
  const raw = post.body || '';
  const beforeMore = raw.split(/<!--\s*more\s*-->/i)[0] || raw;
  const plain = beforeMore
    .replace(/```[\s\S]*?```/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (plain.length <= maxLength) return plain;
  return `${plain.slice(0, maxLength).trim()}…`;
}

export function groupPostsByYear(posts: BlogPost[]): Array<{ year: number; posts: BlogPost[] }> {
  const map = new Map<number, BlogPost[]>();
  for (const post of posts) {
    const year = post.data.date.getUTCFullYear();
    const list = map.get(year) || [];
    list.push(post);
    map.set(year, list);
  }
  return Array.from(map.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([year, group]) => ({ year, posts: group }));
}

export function collectTaxonomies(posts: BlogPost[]) {
  const categories = new Map<string, BlogPost[]>();
  const tags = new Map<string, BlogPost[]>();

  for (const post of posts) {
    for (const cat of post.data.categories) {
      const list = categories.get(cat) || [];
      list.push(post);
      categories.set(cat, list);
    }
    for (const tag of post.data.tags) {
      const list = tags.get(tag) || [];
      list.push(post);
      tags.set(tag, list);
    }
  }

  return {
    categories: Array.from(categories.entries()).sort((a, b) => b[1].length - a[1].length),
    tags: Array.from(tags.entries()).sort((a, b) => b[1].length - a[1].length),
  };
}
