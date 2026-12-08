/**
 * Browser-side API helper. Use it from Client Components:
 *
 *   const data = await api<Paginated<AccountRow>>("/admin/accounts?page=2");
 *   await api("/users/me", { method: "PATCH", body: { name } });
 *
 * - Always sends the httpOnly login cookies (ACC-19). Never store tokens in
 *   localStorage/sessionStorage.
 * - On 401 it refreshes the session once (POST /api/auth/refresh) and retries.
 * - Throws ApiError with the backend's message(s).
 */

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly messages: string[],
    public readonly code?: string,
  ) {
    super(messages[0] ?? "Something went wrong");
    this.name = "ApiError";
  }
}

export interface ApiOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  /** Plain objects are sent as JSON; FormData is sent as multipart. */
  body?: unknown;
  /** Set false for login/refresh themselves. */
  retryOnUnauthorized?: boolean;
  signal?: AbortSignal;
}

/** Fired when the session can't be refreshed, so the app can go to /login. */
export const SESSION_EXPIRED_EVENT = "app:session-expired";
export const PASSWORD_CHANGE_REQUIRED = "PASSWORD_CHANGE_REQUIRED";

let refreshing: Promise<boolean> | null = null;

/** One refresh at a time, even if several requests get 401 together. */
export function refreshSession(): Promise<boolean> {
  refreshing ??= fetch("/api/auth/refresh", {
    method: "POST",
    credentials: "include",
  })
    .then((res) => res.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

async function parseError(res: Response): Promise<ApiError> {
  let messages: string[] = [];
  let code: string | undefined;
  try {
    const data = (await res.json()) as {
      message?: string | string[];
      code?: string;
    };
    if (Array.isArray(data.message)) {
      messages = data.message;
    } else if (data.message) {
      messages = [data.message];
    }
    code = data.code;
  } catch {
    // Not JSON (e.g. the backend is down).
  }
  if (messages.length === 0) {
    messages = [
      res.status >= 500 || res.status === 0
        ? "The server is not responding. Please try again."
        : `Request failed (${res.status})`,
    ];
  }
  return new ApiError(res.status, messages, code);
}

export async function api<T = unknown>(
  path: string,
  options: ApiOptions = {},
): Promise<T> {
  const { method = "GET", body, retryOnUnauthorized = true, signal } = options;
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;

  const send = () =>
    fetch(`/api${path}`, {
      method,
      credentials: "include",
      signal,
      headers:
        body !== undefined && !isForm
          ? { "Content-Type": "application/json" }
          : undefined,
      body:
        body === undefined
          ? undefined
          : isForm
            ? (body as FormData)
            : JSON.stringify(body),
    });

  let res: Response;
  try {
    res = await send();
  } catch (error) {
    if ((error as Error).name === "AbortError") throw error;
    throw new ApiError(0, ["Cannot reach the server. Check your connection."]);
  }

  if (res.status === 401 && retryOnUnauthorized) {
    if (await refreshSession()) {
      res = await send();
    } else if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    }
  }

  if (!res.ok) {
    const error = await parseError(res);
    if (error.code === PASSWORD_CHANGE_REQUIRED && typeof window !== "undefined") {
      // AuthProvider listens and opens /change-password.
      window.dispatchEvent(new Event(PASSWORD_CHANGE_REQUIRED));
    }
    throw error;
  }

  if (res.status === 204) {
    return undefined as T;
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/**
 * Splits backend validation messages into per-field errors (GEN-02).
 * Nest messages usually start with the field name ("email must be an email");
 * anything that doesn't match a field is returned in `general`.
 */
export function splitFieldErrors<F extends string>(
  error: unknown,
  fields: readonly F[],
  hints: Partial<Record<F, RegExp>> = {},
): { fieldErrors: Partial<Record<F, string>>; general: string[] } {
  if (!(error instanceof ApiError)) {
    return { fieldErrors: {}, general: ["Something went wrong. Please try again."] };
  }
  const fieldErrors: Partial<Record<F, string>> = {};
  const general: string[] = [];
  for (const message of error.messages) {
    const field = fields.find(
      (f) =>
        message.toLowerCase().startsWith(f.toLowerCase()) ||
        hints[f]?.test(message),
    );
    if (field && !fieldErrors[field]) {
      fieldErrors[field] = message;
    } else {
      general.push(message);
    }
  }
  return { fieldErrors, general };
}
