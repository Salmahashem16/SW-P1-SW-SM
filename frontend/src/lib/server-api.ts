import { cookies } from "next/headers";

/**
 * Server Component API helper (Dynamic SSR pages). Forwards the user's
 * cookies to the backend. Call it inside a <Suspense> boundary, because it
 * reads cookies at request time.
 *
 *   const result = await serverApi<Paginated<AccountRow>>("/admin/accounts");
 *   if (!result.ok) return <ApiErrorState result={result} />;
 */

const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:4000";

export type ServerResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; message: string; code?: string };

export async function serverApi<T>(path: string): Promise<ServerResult<T>> {
  const cookieHeader = (await cookies())
    .getAll()
    .map((c) => `${c.name}=${encodeURIComponent(c.value)}`)
    .join("; ");

  let res: Response;
  try {
    res = await fetch(`${BACKEND_URL}/api${path}`, {
      headers: cookieHeader ? { cookie: cookieHeader } : undefined,
      cache: "no-store",
    });
  } catch {
    return {
      ok: false,
      status: 0,
      message: "Cannot reach the server. Is the backend running?",
    };
  }

  if (res.ok) {
    return { ok: true, status: res.status, data: (await res.json()) as T };
  }

  let message = `Request failed (${res.status})`;
  let code: string | undefined;
  try {
    const body = (await res.json()) as { message?: string | string[]; code?: string };
    message = Array.isArray(body.message) ? body.message.join(" ") : (body.message ?? message);
    code = body.code;
  } catch {
    // keep the default message
  }
  return { ok: false, status: res.status, message, code };
}

/** Turns a page's searchParams into a backend query string. */
export function toQuery(
  params: Record<string, string | string[] | undefined>,
  allowed: readonly string[],
): string {
  const search = new URLSearchParams();
  for (const key of allowed) {
    const value = params[key];
    const single = Array.isArray(value) ? value[0] : value;
    if (single) search.set(key, single);
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}
