import { cacheLife } from "next/cache";

import type { Hotel } from "./hotel-types";

/**
 * Member 4: the public hotel name/description for the page's SEO metadata
 * only. Fetched as a guest (no cookies) and cached for minutes, so it never
 * holds up the page. The page body itself is Dynamic SSR (live rooms).
 */
const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:4000";

export async function getHotelForMetadata(id: string): Promise<Pick<Hotel, "name" | "city" | "country" | "description" | "photos"> | null> {
  "use cache";
  cacheLife("minutes");

  if (!/^[a-f0-9]{24}$/i.test(id)) return null;
  const res = await fetch(`${BACKEND_URL}/api/hotels/${id}`);
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  const hotel = (await res.json()) as Hotel;
  return { name: hotel.name, city: hotel.city, country: hotel.country, description: hotel.description, photos: hotel.photos };
}
