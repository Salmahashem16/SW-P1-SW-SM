"use client";

import { useEffect, useState } from "react";

import { api } from "./api";
import type { Attraction, City, Country } from "./itinerary-types";

export interface ReferenceData {
  countries: Country[];
  cities: City[];
  loading: boolean;
  error: string | null;
}

let cache: Promise<{ countries: Country[]; cities: City[] }> | null = null;

/** GEN-12: the predefined countries and cities, loaded once per page visit. */
export function useReferenceData(): ReferenceData {
  const [state, setState] = useState<ReferenceData>({ countries: [], cities: [], loading: true, error: null });
  useEffect(() => {
    let active = true;
    cache ??= Promise.all([api<Country[]>("/reference/countries"), api<City[]>("/reference/cities")]).then(
      ([countries, cities]) => ({ countries, cities }),
    );
    cache
      .then((data) => active && setState({ ...data, loading: false, error: null }))
      .catch(() => {
        cache = null;
        if (active) setState({ countries: [], cities: [], loading: false, error: "Could not load the country and city lists." });
      });
    return () => {
      active = false;
    };
  }, []);
  return state;
}

/** ITN-10: attractions for one city. */
export function fetchAttractions(cityId: string): Promise<Attraction[]> {
  return api<Attraction[]>(`/reference/attractions?city=${encodeURIComponent(cityId)}`);
}

/** Display name for a stored city id, falling back to the id itself. */
export function cityName(cities: City[], id: string): string {
  return cities.find((c) => c.id === id)?.name ?? id;
}

export function countryName(countries: Country[], code: string): string {
  return countries.find((c) => c.code === code)?.name ?? code;
}
