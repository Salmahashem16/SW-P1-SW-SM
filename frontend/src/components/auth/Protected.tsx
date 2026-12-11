import { redirect } from "next/navigation";
import { Suspense } from "react";
import type { ReactNode } from "react";

import { serverApi } from "@/lib/server-api";
import type { ServerResult } from "@/lib/server-api";
import { ROUTES } from "@/lib/routes";
import type { PublicUser, UserRole } from "@/lib/types";
import { Alert } from "../ui/Alert";
import { ButtonLink } from "../ui/Button";
import { LoadingState } from "../ui/Loading";
import { SessionRecovery } from "./SessionRecovery";

/**
 * Route protection for pages and layouts (ACC-11). It only decides what to
 * show; the backend still checks every request (GEN-13).
 *
 *   <Protected roles={["admin"]}>{children}</Protected>
 *   <Protected>{(user) => <Profile user={user} />}</Protected>   // any role
 */
export function Protected({
  roles,
  allowPasswordChange = false,
  children,
}: {
  roles?: UserRole[];
  /** Only for the change-password page itself. */
  allowPasswordChange?: boolean;
  children: ReactNode | ((user: PublicUser) => ReactNode);
}) {
  return (
    <Suspense fallback={<LoadingState />}>
      <Gate roles={roles} allowPasswordChange={allowPasswordChange}>
        {children}
      </Gate>
    </Suspense>
  );
}

async function Gate({
  roles,
  allowPasswordChange,
  children,
}: {
  roles?: UserRole[];
  allowPasswordChange: boolean;
  children: ReactNode | ((user: PublicUser) => ReactNode);
}) {
  // GET /auth/me returns { user }.
  const result = await serverApi<{ user: PublicUser }>("/auth/me");

  if (!result.ok) {
    return <ApiErrorState result={result} />;
  }

  const user = result.data.user;
  if (user.mustChangePassword && !allowPasswordChange) {
    redirect(ROUTES.changePassword);
  }
  if (roles && !roles.includes(user.role)) {
    return <Forbidden />;
  }
  return <>{typeof children === "function" ? children(user) : children}</>;
}

export function Forbidden() {
  return (
    <div className="mx-auto max-w-lg py-12">
      <Alert tone="warning" title="You don't have access to this page">
        This page is only available to other account types.
      </Alert>
      <div className="mt-4">
        <ButtonLink href={ROUTES.home} variant="secondary">
          Back to home
        </ButtonLink>
      </div>
    </div>
  );
}

/** What a server page shows when its API call failed. */
export function ApiErrorState({ result }: { result: Extract<ServerResult<unknown>, { ok: false }> }) {
  if (result.status === 401) return <SessionRecovery />;
  if (result.status === 403 && result.code === "PASSWORD_CHANGE_REQUIRED") {
    redirect(ROUTES.changePassword);
  }
  if (result.status === 403) return <Forbidden />;
  return (
    <div className="py-6">
      <Alert tone="error" title="Something went wrong">
        {result.message}
      </Alert>
    </div>
  );
}
