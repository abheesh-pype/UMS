/** The university a signed-out visitor is dealing with, taken from ?u=CODE (set by links from its website). */
export const getUniversityCode = () => {
  const code = new URLSearchParams(window.location.search).get('u') || '';
  return /^[A-Za-z0-9-]+$/.test(code) ? code : '';
};

/** Adds the current university to a public link, so the next page stays with it. */
export const withUniversity = (path: string) => {
  const code = getUniversityCode();
  return code ? `${path}?u=${encodeURIComponent(code)}` : path;
};
