import type { Metadata } from "next";

import { Protected } from "@/components/auth/Protected";
import { PostEditor } from "@/components/blog/PostEditor";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata: Metadata = { title: "Write a post", robots: { index: false } };

/** BLG-01: blog editor. Dynamic SSR (login check) + Client Component form. */
export default function NewPostPage() {
  return (
    <Protected roles={["registeredUser"]}>
      <div className="mx-auto max-w-3xl">
        <PageHeader
          title="Write a post"
          description="Save it as a draft to finish later, or publish it now."
        />
        <PostEditor />
      </div>
    </Protected>
  );
}
