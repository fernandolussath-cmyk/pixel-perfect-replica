import { useCallback, useEffect, useState } from "react";
import { addInterest, emptyProfile, readProfile, RECOMMENDATION_KEY, type RecommendationProfile } from "@/lib/recommendations";

const changedEvent = "bazar-recommendations-changed";
function loadProfile() {
  const seed = crypto.randomUUID();
  try { return readProfile(localStorage.getItem(RECOMMENDATION_KEY), Date.now(), seed); }
  catch { return emptyProfile(seed); }
}
function saveProfile(profile: RecommendationProfile) {
  try { localStorage.setItem(RECOMMENDATION_KEY, JSON.stringify(profile)); } catch { /* Storage can be disabled. */ }
  window.dispatchEvent(new CustomEvent(changedEvent, { detail: profile }));
}
export function useRecommendations() {
  const [profile, setProfile] = useState<RecommendationProfile>(() => emptyProfile());
  useEffect(() => {
    const initial = loadProfile();
    setProfile(initial);
    try { localStorage.setItem(RECOMMENDATION_KEY, JSON.stringify(initial)); } catch { /* Ranking still works. */ }
    const onChange = (event: Event) => setProfile((event as CustomEvent<RecommendationProfile>).detail);
    const onStorage = (event: StorageEvent) => { if (event.key === RECOMMENDATION_KEY) setProfile(loadProfile()); };
    window.addEventListener(changedEvent, onChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(changedEvent, onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  const recordCategory = useCallback((category: string) => {
    saveProfile(addInterest(loadProfile(), category, Date.now()));
  }, []);
  const recordLocation = useCallback((province: string, municipality: string) => {
    if (!province) return;
    saveProfile({ ...loadProfile(), province, municipality, locationAt: Date.now() });
  }, []);
  const clearPreferences = useCallback(() => saveProfile(emptyProfile(crypto.randomUUID())), []);
  return { profile, recordCategory, recordLocation, clearPreferences };
}