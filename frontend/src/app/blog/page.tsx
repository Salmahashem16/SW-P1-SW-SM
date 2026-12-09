import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";

import { FilterBar } from "@/components/admin/FilterBar";
import { ApiErrorState } from "@/components/auth/Protected";
import { BlogAuthorActions } from "@/components/blog/BlogAuthorActions";
import { PostGrid } from "@/components/blog/PostCard";
import { EmptyState } from "@/components/ui/EmptyState";
import { TableSkeleton } from "@/components/ui/Loading";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import type { PostSummary } from "@/lib/blog-types";
import { ROUTES } from "@/lib/routes";
import { serverApi, toQuery } from "@/lib/server-api";
import type { Paginated } from "@/lib/types";

export const metadata: Metadata = {
  title: "Travel blog",
  description: "Travel stories, tips and photos from other travellers. Search by title, tag or author.",
};

type Search = Record<string, string | string[] | undefined>;

/**
 * BLG-02 browse (newest first), BLG-08 tag filter, BLG-09 keyword search
 * (sorted by likes + comments). Dynamic SSR: the URL holds the filters.
 */
export default function BlogPage({ searchParams }: PageProps<"/blog">) {
  return (
    <>
      <PageHeader
        title="Travel blog"
        description="Stories, tips and photos from other travellers."
        actions={<BlogAuthorActions />}
      />
      <Suspense fallback={<TableSkeleton rows={6} />}>
        <FilterBar
          filters={[
            { name: "q", label: "Search", type: "text", placeholder: "Title, tag or author" },
            { name: "tag", label: "Tag", type: "text", placeholder: "e.g. egypt" },
          ]}
        />
        <PostResults searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function PostResults({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const result = await serverApi<Paginated<PostSummary>>(`/posts${toQuery(params, ["q", "tag", "page"])}`);
  if (!result.ok) return <ApiErrorState result={result} />;

  const { items, page, totalPages, total } = result.data;
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const tag = typeof params.tag === "string" ? params.tag.trim().toLowerCase() : "";

  if (items.length === 0) {
    return (
      <EmptyState
        icon="✍"
        title={q || tag ? "No results" : "No posts yet"}
        message={
          q || tag
            ? "No published posts match your search. Try another word or tag."
            : "Be the first to share a travel story."
        }
        action={
          q || tag ? (
            <Link href={ROUTES.blog} className="text-sm font-medium text-primary hover:underline">
              Show all posts
            </Link>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      {(q || tag) && (
        <p className="text-sm text-muted" role="status">
          {total} result{total === 1 ? "" : "s"}
          {q && <> for “{q}”</>}
          {tag && <> tagged #{tag}</>}
          {q && " · most liked and commented first"}
        </p>
      )}
      <PostGrid posts={items} />
      <Pagination page={page} totalPages={totalPages} total={total} basePath={ROUTES.blog} query={params} />
    </div>
  );
}
