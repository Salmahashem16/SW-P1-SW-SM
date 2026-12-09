"use server";

import { updateTag } from "next/cache";

import { authorTag, postTag } from "@/lib/blog-cache";

/**
 * Refreshes the cached (ISR) post and author pages after a change, so the
 * author or admin sees it right away instead of after the cache expires.
 * It only clears cache entries; it changes no data, and the backend still
 * checks who may change what (GEN-13).
 */
export async function refreshBlogCache(postId?: string | null, authorId?: string | null) {
  const isId = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{24}$/i.test(v);
  if (isId(postId)) updateTag(postTag(postId));
  if (isId(authorId)) updateTag(authorTag(authorId));
}
