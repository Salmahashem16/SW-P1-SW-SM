import { Suspense } from "react";
import type { Metadata } from "next";

import { PostView } from "@/components/blog/PostView";
import { PrivatePost } from "@/components/blog/PrivatePost";
import { Alert } from "@/components/ui/Alert";
import { LoadingState } from "@/components/ui/Loading";
import { getPublishedPost } from "@/lib/blog-cache";

/**
 * BLG-02 post page. Rendering: ISR. The published post is fetched once as
 * a guest and cached (lib/blog-cache.ts), so every visitor gets the same
 * static article; it is refreshed after edits and moderation. Likes,
 * comments and reporting depend on who is viewing, so they are Client
 * Components inside the page (PostInteractions).
 */
export async function generateMetadata({ params }: PageProps<"/blog/[id]">): Promise<Metadata> {
  const { id } = await params;
  const post = await getPublishedPost(id).catch(() => null);
  if (!post) return { title: "Blog post", robots: { index: false } };

  const description = post.body.replace(/\s+/g, " ").slice(0, 160);
  return {
    title: post.title,
    description,
    keywords: post.tags,
    authors: [{ name: post.author.name }],
    openGraph: {
      type: "article",
      title: post.title,
      description,
      publishedTime: post.publishedAt ?? undefined,
      tags: post.tags,
      images: post.images[0] ? [post.images[0].url] : undefined,
    },
  };
}

export default function PostPage({ params }: PageProps<"/blog/[id]">) {
  return (
    <Suspense fallback={<LoadingState label="Loading post…" />}>
      <PostContent params={params} />
    </Suspense>
  );
}

async function PostContent({ params }: { params: PageProps<"/blog/[id]">["params"] }) {
  const { id } = await params;

  let post;
  try {
    post = await getPublishedPost(id);
  } catch {
    return (
      <Alert tone="error" title="Could not load this post">
        The server is not responding. Please try again in a moment.
      </Alert>
    );
  }

  // Not public: it may be the viewer's own draft or a post an admin hid.
  // PrivatePost asks again with the viewer's login, or shows "not found".
  if (!post) return <PrivatePost id={id} />;

  return <PostView post={post} />;
}
