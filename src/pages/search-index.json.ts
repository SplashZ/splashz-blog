import type { APIRoute } from 'astro';
import { formatDate, getPostExcerpt, getPostSlug, getPublishedPosts } from '../utils/posts';
import { withBase } from '../utils/url';

export const GET: APIRoute = async () => {
  const posts = await getPublishedPosts();

  const index = posts.map((post) => ({
    title: post.data.title,
    url: withBase(`/posts/${getPostSlug(post)}/`),
    date: formatDate(post.data.date),
    categories: post.data.categories,
    tags: post.data.tags,
    description: getPostExcerpt(post, 140),
  }));

  return new Response(JSON.stringify(index), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
};
