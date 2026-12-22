import { getCatalogOptions } from "./api.gen";
import { useAsync } from "./use-async";

/** Provinces and their municipalities, as the website lists them. */
export function usePlaces() {
  const options = useAsync(getCatalogOptions, []);
  const places = options.data?.places ?? [];
  const provinces = [...new Set(places.map((place) => place.province))];
  return {
    categories: options.data?.categories ?? [],
    provinces,
    municipalitiesOf: (province: string) => places.filter((place) => !province || place.province === province).map((place) => place.municipality),
    failed: options.failed,
    reload: options.reload,
  };
}
