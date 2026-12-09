import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";

import { DataTable, Td } from "@/components/admin/DataTable";
import { FilterBar } from "@/components/admin/FilterBar";
import { ApiErrorState, Protected } from "@/components/auth/Protected";
import { BlogAuthorActions } from "@/components/blog/BlogAuthorActions";
import { MyPostActions } from "@/components/blog/MyPostActions";
import { PostStats } from "@/components/blog/PostCard";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Loading";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import type { MyPostRow } from "@/lib/blog-types";
import { formatDate } from "@/lib/format";
import { postPath, ROUTES } from "@/lib/routes";
import { serverApi, toQuery } from "@/lib/server-api";
import type { Paginated } from "@/lib/types";

export const metadata: Metadata = { title: "My posts", robots: { index: false } };

type Search = Record<string, string | string[] | undefined>;

/** BLG-03: your posts including drafts; BLG-04 edit and delete. Dynamic SSR. */
export default function MyPostsPage({ searchParams }: PageProps<"/blog/mine">) {
  return (
    <Protected roles={["registeredUser"]}>
      <PageHeader
        title="My posts"
        description="Your drafts and published posts."
        actions={<BlogAuthorActions />}
      />
      <Suspense fallback={<TableSkeleton />}>
        <FilterBar
          filters={[
            {
              name: "status",
              label: "Status",
              type: "select",
              options: [
                { value: "draft", label: "Drafts" },
                { value: "published", label: "Published" },
              ],
            },
          ]}
        />
        <MyPostsTable searchParams={searchParams} />
      </Suspense>
    </Protected>
  );
}

async function MyPostsTable({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const result = await serverApi<Paginated<MyPostRow>>(`/posts/mine${toQuery(params, ["status", "page"])}`);
  if (!result.ok) return <ApiErrorState result={result} />;
  const { items, page, totalPages, total } = result.data;

  if (items.length === 0) {
    return (
      <EmptyState
        icon="✍"
        title={params.status ? "No posts with this status" : "You haven't written any posts yet"}
        message="Share a trip, a tip or your favourite photos."
        action={<ButtonLink href={ROUTES.blogNew}>Write your first post</ButtonLink>}
      />
    );
  }

  return (
    <div className="space-y-4">
      <DataTable head={["Title", "Status", "Updated", "Likes & comments", "Actions"]} caption="My posts">
        {items.map((post) => (
          <tr key={post.id}>
            <Td>
              <Link href={postPath(post.id)} className="font-medium hover:text-primary hover:underline">
                {post.title}
              </Link>
              {post.tags.length > 0 && (
                <p className="mt-0.5 text-xs text-muted">{post.tags.map((t) => `#${t}`).join(" ")}</p>
              )}
            </Td>
            <Td>
              <Badge tone={post.status === "published" ? "success" : "warning"}>
                {post.status === "published" ? "Published" : "Draft"}
              </Badge>
            </Td>
            <Td className="whitespace-nowrap">{formatDate(post.updatedAt)}</Td>
            <Td>
              <PostStats likes={post.likeCount} comments={post.commentCount} />
            </Td>
            <Td>
              <MyPostActions post={post} />
            </Td>
          </tr>
        ))}
      </DataTable>
      <Pagination page={page} totalPages={totalPages} total={total} basePath={ROUTES.myPosts} query={params} />
    </div>
  );
}
