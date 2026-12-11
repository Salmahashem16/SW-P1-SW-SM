import { ROUTES } from "./routes";

/** Member 6: itinerary pages. */
export const newItineraryPath = `${ROUTES.itineraries}/new`;
export const itineraryPath = (id: string) => `${ROUTES.itineraries}/${id}`;
export const publicItineraryPath = (id: string) => `${ROUTES.publicItineraries}/${id}`;
