import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";

import { addInterest, emptyProfile, readProfile, RECOMMENDATION_KEY, type RecommendationProfile } from "./recommendations";

function freshSeed() {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 1e9).toString(36)}`;
}

/** The person's interests and chosen place, kept only on this phone. */
export function useRecommendations() {
  const [profile, setProfile] = useState<RecommendationProfile>(() => emptyProfile());

  useEffect(() => {
    AsyncStorage.getItem(RECOMMENDATION_KEY)
      .then((raw) => setProfile(readProfile(raw, Date.now(), freshSeed())))
      .catch(() => undefined);
  }, []);

  const save = useCallback((update: (current: RecommendationProfile) => RecommendationProfile) => {
    setProfile((current) => {
      const next = update(current);
      AsyncStorage.setItem(RECOMMENDATION_KEY, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  }, []);

  return {
    profile,
    recordCategory: (slug: string) => save((current) => addInterest(current, slug, Date.now())),
    recordLocation: (province: string, municipality: string) =>
      save((current) => ({ ...current, province, municipality, locationAt: province ? Date.now() : 0 })),
    clearPreferences: () => {
      AsyncStorage.removeItem(RECOMMENDATION_KEY).catch(() => undefined);
      setProfile(emptyProfile(freshSeed()));
    },
  };
}
