import Link from "next/link";

import type { PostAuthor, PostSummary } from "@/lib/blog-types";
import { formatDate } from "@/lib/format";
import { authorPath, postPath, tagPath } from "@/lib/routes";

/** BLG-08: tags are clickable and list the posts that have them. */
export function TagList({ tags, className = "" }: { tags: string[]; className?: string }) {
  if (tags.length === 0) return null;
  return (
    <ul className={`flex flex-wrap gap-1.5 ${className}`} aria-label="Tags">
      {tags.map((tag) => (
        <li key={tag}>
          <Link
            href={tagPath(tag)}
            className="inline-block rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-medium text-primary-dark hover:bg-primary/20"
          >
            #{tag}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** BLG-12: author names link to the public author page. */
export function AuthorLink({ author, className = "" }: { author: PostAuthor; className?: string }) {
  if (!author.id || author.name === "Deleted user") {
    return <span className={`text-muted ${className}`}>{author.name}</span>;
  }
  return (
    <Link href={authorPath(author.id)} className={`font-medium hover:text-primary hover:underline ${className}`}>
      {author.name}
    </Link>
  );
}

export function PostStats({ likes, comments }: { likes: number; comments: number }) {
  return (
    <span className="flex items-center gap-3 text-xs text-muted">
      <span aria-label={`${likes} likes`}>♥ {likes}</span>
      <span aria-label={`${comments} comments`}>💬 {comments}</span>
    </span>
  );
}

/** BLG-02 / BLG-09: one post in a list: title, author, date, excerpt. */
export function PostCard({ post }: { post: PostSummary }) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-white shadow-sm transition hover:shadow-md">
      {post.coverImage && (
        <Link href={postPath(post.id)} tabIndex={-1} aria-hidden>
          {/* eslint-disable-next-line @next/next/no-img-element -- served by the backend through /api/uploads */}
          <img src={post.coverImage} alt="" className="aspect-[16/9] w-full object-cover" loading="lazy" />
        </Link>
      )}
      <div className="flex flex-1 flex-col gap-2 p-5">
        <h2 className="text-lg font-semibold leading-snug">
          <Link href={postPath(post.id)} className="hover:text-primary">
            {post.title}
          </Link>
        </h2>
        <p className="text-xs text-muted">
          <AuthorLink author={post.author} /> · {formatDate(post.publishedAt)}
        </p>
        <p className="line-clamp-3 flex-1 text-sm text-foreground/80">{post.excerpt}</p>
        <TagList tags={post.tags} />
        <div className="pt-1">
          <PostStats likes={post.likeCount} comments={post.commentCount} />
        </div>
      </div>
    </article>
  );
}

export function PostGrid({ posts }: { posts: PostSummary[] }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {posts.map((post) => (
        <li key={post.id}>
          <PostCard post={post} />
        </li>
      ))}
    </ul>
  );
}
