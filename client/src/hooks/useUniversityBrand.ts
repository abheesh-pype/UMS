import { useEffect, useLayoutEffect, useState } from 'react';
import api from '@/lib/api';
import { applyBrand, recallUniversity, rememberUniversity, type University } from '@/lib/brand';

const CHANGED = 'university-brand-changed';

/** Call after saving a university's name, logo or colors so the sidebar picks it up. */
export const notifyBrandChanged = () => window.dispatchEvent(new Event(CHANGED));

/** Name, logo and colors of the signed-in user's own university. */
export function useUniversityBrand(userId?: string) {
  const [loaded, setLoaded] = useState<University | null>(null);
  // Never show the previous account's university
  const university = userId ? (loaded?.userId === userId ? loaded : recallUniversity(userId)) : null;

  useEffect(() => {
    let active = true;
    const load = () => {
      // Available to every role, unlike the organization endpoints
      api.get('/auth/me')
        .then(response => { if (active) setLoaded(rememberUniversity(response.data.data)); })
        .catch(() => { /* what is already shown stays */ });
    };
    if (userId) load();
    window.addEventListener(CHANGED, load);
    return () => { active = false; window.removeEventListener(CHANGED, load); };
  }, [userId]);

  // Before the screen is painted; removed again on sign-out
  const colors = JSON.stringify(university?.brand ?? null);
  useLayoutEffect(() => {
    applyBrand(JSON.parse(colors));
    return () => applyBrand(null);
  }, [colors]);

  return university;
}
