/** Member 2: shapes returned by the blog and moderation endpoints. */

import type { Paginated } from "./types";

/** BLG-08: same limits as the backend. */
export const MAX_TAGS = 5;
export const MAX_TAG_LENGTH = 30;
export const MAX_TITLE_LENGTH = 150;
/** BLG-05 / BLG-07 */
export const MAX_COMMENT_LENGTH = 500;
/** GEN-09 */
export const MAX_REPORT_REASON = 500;

export type PostStatus = "draft" | "published";

export interface PostAuthor {
  id: string | null;
  name: string;
}

/** GET /api/posts (BLG-02, BLG-09), GET /api/tags/:tag/posts (BLG-08). */
export interface PostSummary {
  id: string;
  title: string;
  excerpt: string;
  author: PostAuthor;
  publishedAt: string | null;
  tags: string[];
  coverImage: string | null;
  likeCount: number;
  commentCount: number;
}

export interface PostImage {
  id: string;
  url: string;
}

/** GET /api/posts/:id (BLG-02) */
export interface PostDetail {
  id: string;
  title: string;
  body: string;
  status: PostStatus;
  author: PostAuthor;
  createdAt: string;
  publishedAt: string | null;
  updatedAt: string;
  tags: string[];
  images: PostImage[];
  likeCount: number;
  commentCount: number;
  likedByMe: boolean;
  comments: CommentView[];
  isAuthor: boolean;
}

/** GET /api/posts/mine (BLG-03) */
export interface MyPostRow {
  id: string;
  title: string;
  excerpt: string;
  status: PostStatus;
  tags: string[];
  coverImage: string | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  likeCount: number;
  commentCount: number;
}

/** BLG-05 / BLG-07 */
export interface CommentView {
  id: string;
  body: string;
  author: PostAuthor;
  createdAt: string;
  updatedAt: string;
  isAuthor: boolean;
}

/** PUT / DELETE /api/posts/:id/like (BLG-06) */
export interface LikeState {
  liked: boolean;
  likeCount: number;
}

/** GET /api/authors/:id (BLG-12) */
export interface AuthorPage {
  author: { id: string; name: string; joinedAt: string | null };
  posts: Paginated<PostSummary>;
  itineraries: Paginated<{
    id: string;
    title: string;
    countries: string[];
    startDate: string;
    dayCount: number;
  }>;
}

/** GEN-09 / GEN-10: GET /api/admin/reports */
export const REPORT_TARGET_TYPES = ["post", "comment", "review", "itinerary"] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];
export type ReportResolution = "dismissed" | "hidden" | "deleted";

export interface ReportRow {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: string;
  status: "open" | "resolved";
  resolution: ReportResolution | null;
  adminNote: string | null;
  reporter: { id: string; name: string | null; email: string | null } | null;
  resolvedBy: { id: string; name: string | null } | null;
  resolvedAt: string | null;
  createdAt: string | null;
  openReportsOnTarget: number;
  target: {
    exists: boolean;
    authorId: string | null;
    isHidden: boolean;
    preview: string | null;
  };
}

export const REPORT_TARGET_LABELS: Record<ReportTargetType, string> = {
  post: "Post",
  comment: "Comment",
  review: "Review",
  itinerary: "Itinerary",
};

export const RESOLUTION_LABELS: Record<ReportResolution, string> = {
  dismissed: "Dismissed",
  hidden: "Content hidden",
  deleted: "Content deleted",
};
