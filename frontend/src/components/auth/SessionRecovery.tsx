"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

import { refreshSession } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import { LoadingState } from "../ui/Loading";

/**
 * Rendered by a server page when the backend said 401. The access cookie
 * lasts 15 minutes, so first try to refresh the session and reload the page;
 * if that fails, go to the login page and come back here afterwards.
 */
export function SessionRecovery() {
  const router = useRouter();
  const pathname = usePathname();
  const tried = useRef(false);

  useEffect(() => {
    if (tried.current) return;
    tried.current = true;
    void refreshSession().then((ok) => {
      if (ok) {
        router.refresh();
      } else {
        router.replace(`${ROUTES.login}?next=${encodeURIComponent(pathname)}`);
      }
    });
  }, [router, pathname]);

  return <LoadingState label="Checking your session…" />;
}
