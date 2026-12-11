import type { City } from "@/lib/itinerary-types";

/** Runs a change against the API, reloads the itinerary and shows a toast. Throws on failure. */
export type Mutate = (request: () => Promise<unknown>, success: string) => Promise<void>;

export interface EditorContext {
  itineraryId: string;
  cities: City[];
  mutate: Mutate;
}
