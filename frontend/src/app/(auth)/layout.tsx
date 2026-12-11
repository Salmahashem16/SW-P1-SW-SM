import type { ReactNode } from "react";

/** Centered card layout for the login and sign-up pages. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-md py-4 sm:py-10">{children}</div>;
}
