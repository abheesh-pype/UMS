import { useEffect, useState, type ReactNode } from 'react';
import api from '@/lib/api';
import { applyBrand } from '@/lib/brand';
import { getUniversityCode } from '@/lib/university';

/** Shows a public form only once its university's colors are in place. */
export default function BrandGate({ children }: { children: ReactNode }) {
  // Private tracking links name no university, so they keep the default colors
  const [ready, setReady] = useState(() => !getUniversityCode() && !new URLSearchParams(window.location.search).has('invite'));

  useEffect(() => {
    if (ready) return;
    api.get('/public/brand', { timeout: 4000 })
      .then(response => applyBrand(response.data.data))
      .catch(() => { /* the default colors are used */ })
      .finally(() => setReady(true));
  // Runs once: the page later changes its address without the university in it
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => applyBrand(null), []);

  return ready ? <>{children}</> : null;
}
