// Logos are stored in the database as small image data URLs. SVG is refused: it can carry scripts.
export const MAX_LOGO_LENGTH = 400_000;

/** True when the value is acceptable for Organization.logo: absent, cleared, or a small raster image. */
export const isValidLogo = (value: unknown) =>
  value === undefined
  || value === null
  || (typeof value === 'string'
    && value.length <= MAX_LOGO_LENGTH
    && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(value));
