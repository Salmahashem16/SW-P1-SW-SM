import { serverApi } from "@/lib/server-api";
import type { PublicUser } from "@/lib/types";

/**
 * The hotel assigned to the logged-in hotel moderator (ACC-13), or null.
 * The layout already shows "login" / "no access" messages, so pages just
 * render nothing when this is null. The backend checks access again.
 */
export async function moderatorHotelId(): Promise<string | null> {
  const result = await serverApi<{ user: PublicUser }>("/auth/me");
  if (!result.ok) return null;
  const { role, providerType, providerId } = result.data.user;
  return role === "hotelModerator" && providerType === "hotel" ? providerId : null;
}
