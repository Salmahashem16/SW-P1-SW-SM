import { cacheLife, cacheTag } from "next/cache";

import type { AuthorPage, PostDetail } from "./blog-types";

/**
 * Member 2: cached, public (guest) reads for the ISR pages in section 9 of
 * the project description: a published post and a public author page.
 *
 * - No cookies are sent, so the result is the same for every visitor and
 *   can be cached and shared (drafts and hidden posts come back as null).
 * - Cached for hours, and refreshed at once after an edit or a moderation
 *   action through `refreshBlogCache()` (app/blog/actions.ts).
 * - A missing post is cached as null; a failed request throws instead, so
 *   an outage is never cached.
 */

const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:4000";

export const postTag = (id: string) => `post:${id}`;
export const authorTag = (id: string) => `author:${id}`;

async function publicGet<T>(path: string): Promise<T | null> {
  const res = await fetch(`${BACKEND_URL}/api${path}`);
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return (await res.json()) as T;
}

/** BLG-02: a published post, as a guest sees it (ISR). */
export async function getPublishedPost(id: string): Promise<PostDetail | null> {
  "use cache";
  cacheLife("hours");
  cacheTag(postTag(id));

  if (!/^[a-f0-9]{24}$/i.test(id)) return null;
  const post = await publicGet<PostDetail>(`/posts/${id}`);
  if (post?.author.id) cacheTag(authorTag(post.author.id));
  return post;
}

/** BLG-12: public author page (ISR). */
export async function getAuthorPage(
  id: string,
  page: number,
  itineraryPage: number,
): Promise<AuthorPage | null> {
  "use cache";
  cacheLife("hours");
  cacheTag(authorTag(id));

  if (!/^[a-f0-9]{24}$/i.test(id)) return null;
  return publicGet<AuthorPage>(`/authors/${id}?page=${page}&itineraryPage=${itineraryPage}`);
}
