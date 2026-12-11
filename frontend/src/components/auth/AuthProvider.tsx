"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";

import { api, ApiError, PASSWORD_CHANGE_REQUIRED, SESSION_EXPIRED_EVENT } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import type { PublicUser } from "@/lib/types";
import { useToast } from "../ui/Toast";

/**
 * The logged-in user for Client Components (ACC-19: loaded from
 * /api/auth/me, never from storage).
 *
 *   const { user, loading, refreshUser, logout } = useAuth();
 */

interface AuthState {
  user: PublicUser | null;
  loading: boolean;
  /** Reload /auth/me, e.g. after login or a profile change. */
  refreshUser: () => Promise<PublicUser | null>;
  setUser: (user: PublicUser | null) => void;
  logout: (message?: string) => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

/** ACC-06: the backend ends sessions idle for 30 minutes; mirror it here. */
const IDLE_LIMIT_MS = 30 * 60 * 1000;
const ACTIVITY_EVENTS = ["mousemove", "keydown", "click", "scroll", "touchstart"] as const;

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const toast = useToast();
  const [user, setUser] = useState<PublicUser | null>(null);
  const [loading, setLoading] = useState(true);
  const lastActivity = useRef(0);

  const refreshUser = useCallback(async () => {
    try {
      const { user: me } = await api<{ user: PublicUser }>("/auth/me");
      setUser(me);
      return me;
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) {
        // Backend down etc.: treat as logged out but don't crash the app.
        console.warn("Could not load the current user", error);
      }
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(
    async (message?: string) => {
      try {
        await api("/auth/logout", { method: "POST", retryOnUnauthorized: false });
      } catch {
        // Cookies may already be gone; log out locally anyway.
      }
      setUser(null);
      if (message) toast.info(message);
      router.push(ROUTES.login);
      router.refresh();
    },
    [router, toast],
  );

  // Load the session once on start.
  useEffect(() => {
    let active = true;
    api<{ user: PublicUser }>("/auth/me")
      .then((res) => active && setUser(res.user))
      .catch(() => active && setUser(null))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  // ACC-07a: any request refused because a new password is required.
  useEffect(() => {
    const onPasswordChange = () => {
      if (window.location.pathname !== ROUTES.changePassword) router.push(ROUTES.changePassword);
    };
    window.addEventListener(PASSWORD_CHANGE_REQUIRED, onPasswordChange);
    return () => window.removeEventListener(PASSWORD_CHANGE_REQUIRED, onPasswordChange);
  }, [router]);

  // A request failed with 401 and the refresh failed too.
  useEffect(() => {
    const onExpired = () => {
      if (!user) return;
      setUser(null);
      toast.info("Your session has ended. Please log in again.");
      router.push(`${ROUTES.login}?next=${encodeURIComponent(window.location.pathname)}`);
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [user, router, toast]);

  // ACC-06: log out after 30 minutes without activity.
  useEffect(() => {
    if (!user) return;
    lastActivity.current = Date.now();
    const touch = () => {
      lastActivity.current = Date.now();
    };
    ACTIVITY_EVENTS.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const timer = window.setInterval(() => {
      if (Date.now() - lastActivity.current > IDLE_LIMIT_MS) {
        void logout("You were logged out after 30 minutes of inactivity.");
      }
    }, 60 * 1000);
    return () => {
      ACTIVITY_EVENTS.forEach((e) => window.removeEventListener(e, touch));
      window.clearInterval(timer);
    };
  }, [user, logout]);

  const value = useMemo(
    () => ({ user, loading, refreshUser, setUser, logout }),
    [user, loading, refreshUser, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

const subscribeNothing = () => () => {};

/**
 * True once the calling component has hydrated. During hydration React uses
 * the server value (false); components mounted later on the client get true
 * straight away.
 */
function useHydrated(): boolean {
  return useSyncExternalStore(subscribeNothing, () => true, () => false);
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  const hydrated = useHydrated();
  // The server always renders the "loading" state. Content that streams in
  // later (inside <Suspense>, e.g. on /blog/[id]) can hydrate after
  // /auth/me has already answered, so report "loading" until this component
  // has hydrated; otherwise the HTML wouldn't match (React error #418).
  return useMemo(
    () => (hydrated ? ctx : { ...ctx, user: null, loading: true }),
    [ctx, hydrated],
  );
}
