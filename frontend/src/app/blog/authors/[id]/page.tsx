import Link from "next/link";
import { Suspense } from "react";
import type { Metadata } from "next";

import { PostGrid } from "@/components/blog/PostCard";
import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/Loading";
import { Card } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { getAuthorPage } from "@/lib/blog-cache";
import { formatDate } from "@/lib/format";
import { authorPath, ROUTES } from "@/lib/routes";

/**
 * BLG-12 public author page: name, join date, published posts and public
 * itineraries. Rendering: ISR. The data is cached per author and page
 * (lib/blog-cache.ts) and refreshed when the author's posts change.
 */
export async function generateMetadata({ params }: PageProps<"/blog/authors/[id]">): Promise<Metadata> {
  const { id } = await params;
  const data = await getAuthorPage(id, 1, 1).catch(() => null);
  if (!data) return { title: "Author", robots: { index: false } };
  return {
    title: `${data.author.name} – travel stories`,
    description: `Travel posts and public itineraries by ${data.author.name}.`,
  };
}

export default function AuthorPage(props: PageProps<"/blog/authors/[id]">) {
  return (
    <Suspense fallback={<LoadingState label="Loading author…" />}>
      <AuthorContent {...props} />
    </Suspense>
  );
}

const toPage = (value: string | string[] | undefined) => {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(n) && n > 0 ? n : 1;
};

async function AuthorContent({ params, searchParams }: PageProps<"/blog/authors/[id]">) {
  const { id } = await params;
  const query = await searchParams;
  const page = toPage(query.page);
  const itineraryPage = toPage(query.itineraryPage);

  let data;
  try {
    data = await getAuthorPage(id, page, itineraryPage);
  } catch {
    return (
      <Alert tone="error" title="Could not load this author">
        The server is not responding. Please try again in a moment.
      </Alert>
    );
  }

  if (!data) {
    return (
      <EmptyState
        icon="👤"
        title="Author not found"
        message="This author doesn't exist or their account is no longer active."
        action={<ButtonLink href={ROUTES.blog} variant="secondary">Back to the blog</ButtonLink>}
      />
    );
  }

  const { author, posts, itineraries } = data;
  const basePath = authorPath(author.id);

  return (
    <div className="space-y-10">
      <Card className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-primary text-2xl font-semibold text-white" aria-hidden>
          {author.name.charAt(0).toUpperCase()}
        </span>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{author.name}</h1>
          <p className="text-sm text-muted">
            Joined {formatDate(author.joinedAt)} · {posts.total} published post{posts.total === 1 ? "" : "s"} ·{" "}
            {itineraries.total} public itinerar{itineraries.total === 1 ? "y" : "ies"}
          </p>
        </div>
      </Card>

      <section aria-labelledby="author-posts" className="space-y-4">
        <h2 id="author-posts" className="text-xl font-semibold">Posts</h2>
        {posts.items.length === 0 ? (
          <EmptyState icon="✍" title="No published posts yet" />
        ) : (
          <>
            <PostGrid posts={posts.items} />
            <Pagination
              page={posts.page}
              totalPages={posts.totalPages}
              total={posts.total}
              basePath={basePath}
              query={{ itineraryPage: String(itineraryPage) }}
            />
          </>
        )}
      </section>

      <section aria-labelledby="author-itineraries" className="space-y-4">
        <h2 id="author-itineraries" className="text-xl font-semibold">Public itineraries</h2>
        {itineraries.items.length === 0 ? (
          <EmptyState icon="🗺" title="No public itineraries yet" />
        ) : (
          <>
            <ul className="grid gap-3 sm:grid-cols-2">
              {itineraries.items.map((it) => (
                <li key={it.id}>
                  <Link
                    href={`${ROUTES.publicItineraries}/${it.id}`}
                    className="block h-full rounded-xl border border-border bg-white p-4 shadow-sm transition hover:border-primary hover:shadow-md"
                  >
                    <h3 className="font-semibold">{it.title}</h3>
                    <p className="mt-1 text-sm text-muted">
                      {it.countries.join(", ") || "—"} · {it.dayCount} day{it.dayCount === 1 ? "" : "s"} · from{" "}
                      {formatDate(it.startDate)}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
            {itineraries.totalPages > 1 && (
              <nav aria-label="Itinerary pages" className="flex items-center justify-between text-sm">
                <span className="text-muted">
                  Page {itineraries.page} of {itineraries.totalPages}
                </span>
                <span className="flex gap-2">
                  {itineraries.page > 1 && (
                    <ButtonLink href={`${basePath}?page=${page}&itineraryPage=${itineraries.page - 1}`} variant="secondary" size="sm">
                      ‹ Prev
                    </ButtonLink>
                  )}
                  {itineraries.page < itineraries.totalPages && (
                    <ButtonLink href={`${basePath}?page=${page}&itineraryPage=${itineraries.page + 1}`} variant="secondary" size="sm">
                      Next ›
                    </ButtonLink>
                  )}
                </span>
              </nav>
            )}
          </>
        )}
      </section>
    </div>
  );
}
