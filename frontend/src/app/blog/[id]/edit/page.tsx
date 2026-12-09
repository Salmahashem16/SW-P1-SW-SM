import { Suspense } from "react";
import type { Metadata } from "next";

import { ApiErrorState, Protected } from "@/components/auth/Protected";
import { PostEditor } from "@/components/blog/PostEditor";
import { Alert } from "@/components/ui/Alert";
import { ButtonLink } from "@/components/ui/Button";
import { LoadingState } from "@/components/ui/Loading";
import { PageHeader } from "@/components/ui/PageHeader";
import type { PostDetail } from "@/lib/blog-types";
import { postPath, ROUTES } from "@/lib/routes";
import { serverApi } from "@/lib/server-api";

export const metadata: Metadata = { title: "Edit post", robots: { index: false } };

/**
 * BLG-04 / BLG-08 / BLG-10: edit your own post, its tags and images.
 * Dynamic SSR (loaded with the author's login) + Client Component form.
 */
export default function EditPostPage({ params }: PageProps<"/blog/[id]/edit">) {
  return (
    <Protected roles={["registeredUser"]}>
      <div className="mx-auto max-w-3xl">
        <PageHeader title="Edit post" />
        <Suspense fallback={<LoadingState />}>
          <EditForm params={params} />
        </Suspense>
      </div>
    </Protected>
  );
}

async function EditForm({ params }: { params: PageProps<"/blog/[id]/edit">["params"] }) {
  const { id } = await params;
  const result = await serverApi<PostDetail>(`/posts/${id}`);

  if (!result.ok && result.status !== 404) return <ApiErrorState result={result} />;

  if (!result.ok || !result.data.isAuthor) {
    return (
      <div className="space-y-4">
        <Alert tone="warning" title="You can only edit your own posts">
          This post doesn&apos;t exist or belongs to someone else.
        </Alert>
        <ButtonLink href={result.ok ? postPath(id) : ROUTES.myPosts} variant="secondary">
          {result.ok ? "Back to the post" : "Go to my posts"}
        </ButtonLink>
      </div>
    );
  }

  return <PostEditor post={result.data} />;
}
