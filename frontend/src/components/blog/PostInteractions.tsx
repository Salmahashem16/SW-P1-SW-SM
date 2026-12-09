"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { refreshBlogCache } from "@/app/blog/actions";
import { api, ApiError } from "@/lib/api";
import type { LikeState, PostDetail } from "@/lib/blog-types";
import { editPostPath, ROUTES } from "@/lib/routes";
import { useAuth } from "../auth/AuthProvider";
import { Button, ButtonLink } from "../ui/Button";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { ReportButton } from "../ui/ReportButton";
import { useToast } from "../ui/Toast";
import { Comments } from "./Comments";

/**
 * Everything on the post page that depends on the viewer (Client
 * Components, section 9): author's edit/delete, like (BLG-06), report
 * (GEN-09) and comments (BLG-05, BLG-07). Counts are re-read live, since
 * the article above them is cached.
 */
export function PostInteractions({
  postId,
  authorId,
  published,
  initialLikes,
  initialComments,
}: {
  postId: string;
  authorId: string | null;
  published: boolean;
  initialLikes: number;
  initialComments: number;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();

  const [likes, setLikes] = useState(initialLikes);
  const [liked, setLiked] = useState(false);
  const [commentCount, setCommentCount] = useState(initialComments);
  const [liking, setLiking] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const isAuthor = !!user && user.id === authorId;
  const canInteract = user?.role === "registeredUser";
  const loginHref = `${ROUTES.login}?next=${encodeURIComponent(pathname)}`;

  // Fresh counts and "liked by me" (the article itself may be cached).
  // Re-read when the viewer logs in or out.
  const viewerId = user?.id;
  useEffect(() => {
    if (!published) return;
    let active = true;
    api<PostDetail>(`/posts/${postId}`)
      .then((fresh) => {
        if (!active) return;
        setLikes(fresh.likeCount);
        setLiked(fresh.likedByMe);
        setCommentCount(fresh.commentCount);
      })
      .catch(() => {
        // Keep the cached numbers.
      });
    return () => {
      active = false;
    };
  }, [postId, published, viewerId]);

  const toggleLike = async () => {
    setLiking(true);
    try {
      const next = await api<LikeState>(`/posts/${postId}/like`, { method: liked ? "DELETE" : "PUT" });
      setLiked(next.liked);
      setLikes(next.likeCount);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not update your like");
    } finally {
      setLiking(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3 border-y border-border py-3">
        <div className="flex items-center gap-3">
          {published && canInteract && !isAuthor ? (
            <Button
              variant={liked ? "primary" : "secondary"}
              size="sm"
              onClick={toggleLike}
              loading={liking}
              aria-pressed={liked}
            >
              {liked ? "♥ Liked" : "♡ Like"} · {likes}
            </Button>
          ) : (
            <span className="text-sm text-muted" aria-label={`${likes} likes`}>
              ♥ {likes} like{likes === 1 ? "" : "s"}
            </span>
          )}
          {published && !user && (
            <ButtonLink href={loginHref} variant="ghost" size="sm">
              Log in to like
            </ButtonLink>
          )}
          <span className="text-sm text-muted">
            💬 {commentCount} comment{commentCount === 1 ? "" : "s"}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {isAuthor ? (
            <>
              <ButtonLink href={editPostPath(postId)} variant="secondary" size="sm">
                Edit post
              </ButtonLink>
              <Button variant="danger" size="sm" onClick={() => setConfirmDelete(true)}>
                Delete
              </Button>
            </>
          ) : (
            published && <ReportButton targetType="post" targetId={postId} authorId={authorId} />
          )}
        </div>
      </div>

      {published && (
        <Comments
          postId={postId}
          onCountChange={(delta) => setCommentCount((c) => Math.max(0, c + delta))}
        />
      )}

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this post?"
        message="The post, its images, comments and likes will be removed permanently. This cannot be undone."
        confirmLabel="Delete post"
        onConfirm={async () => {
          await api(`/posts/${postId}`, { method: "DELETE" });
          await refreshBlogCache(postId, authorId);
          toast.success("Post deleted");
          router.push(ROUTES.myPosts);
        }}
        onClose={() => setConfirmDelete(false)}
      />
    </div>
  );
}
