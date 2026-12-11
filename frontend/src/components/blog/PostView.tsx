import Link from "next/link";

import type { PostDetail } from "@/lib/blog-types";
import { formatDate } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import { Alert } from "../ui/Alert";
import { Badge } from "../ui/Badge";
import { AuthorLink, TagList } from "./PostCard";
import { PostInteractions } from "./PostInteractions";

/**
 * BLG-02: title, author, date, body, tags, images, likes and comments.
 * Used for the cached public page and for an author's own draft.
 */
export function PostView({ post, notice }: { post: PostDetail; notice?: string }) {
  const isDraft = post.status === "draft";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <nav aria-label="Breadcrumb" className="text-sm">
        <Link href={ROUTES.blog} className="text-muted hover:text-primary">
          ← All posts
        </Link>
      </nav>

      {isDraft && (
        <Alert tone="warning" title="Draft">
          Only you can see this post. Publish it from the editor when it is ready.
        </Alert>
      )}
      {notice && <Alert tone="warning">{notice}</Alert>}

      <article className="space-y-6">
        <header className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {isDraft && <Badge tone="warning">Draft</Badge>}
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{post.title}</h1>
          <p className="text-sm text-muted">
            By <AuthorLink author={post.author} /> ·{" "}
            <time dateTime={post.publishedAt ?? post.createdAt}>
              {formatDate(post.publishedAt ?? post.createdAt)}
            </time>
          </p>
          <TagList tags={post.tags} />
        </header>

        {post.images.length > 0 && <PostImages images={post.images} title={post.title} />}

        <div className="whitespace-pre-line break-words text-base leading-7">{post.body}</div>
      </article>

      <PostInteractions
        postId={post.id}
        authorId={post.author.id}
        published={!isDraft}
        initialLikes={post.likeCount}
        initialComments={post.commentCount}
      />
    </div>
  );
}

function PostImages({ images, title }: { images: PostDetail["images"]; title: string }) {
  const [first, ...rest] = images;
  return (
    <div className="space-y-2">
      {/* eslint-disable-next-line @next/next/no-img-element -- served by the backend through /api/uploads */}
      <img src={first.url} alt={`${title}, photo 1`} className="max-h-[28rem] w-full rounded-xl object-cover" />
      {rest.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {rest.map((image, i) => (
            <li key={image.id}>
              <a href={image.url} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element -- served by the backend through /api/uploads */}
                <img src={image.url} alt={`${title}, photo ${i + 2}`} className="aspect-square w-full rounded-lg object-cover" loading="lazy" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
