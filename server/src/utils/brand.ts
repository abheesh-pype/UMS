// @ts-nocheck
// A university's two brand colours, kept in Organization.metadata.brand.
const HEX = /^#[0-9a-f]{6}$/;

/** WCAG contrast of a colour against white. */
const contrastWithWhite = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
};

export const readBrand = (metadata: any) => {
  const { primary, sidebar } = metadata?.brand ?? {};
  return { primary: HEX.test(primary) ? primary : null, sidebar: HEX.test(sidebar) ? sidebar : null };
};

/** Checks submitted colours. Empty values mean "use the default". */
export const parseBrand = (input: any): { brand?: { primary: string | null; sidebar: string | null }; error?: string } => {
  const brand = { primary: null, sidebar: null };
  for (const key of ['primary', 'sidebar'] as const) {
    const value = input?.[key];
    if (!value) continue;
    if (typeof value !== 'string' || !HEX.test(value.toLowerCase())) return { error: 'Colors must look like #1a2b3c' };
    brand[key] = value.toLowerCase();
  }
  if (brand.primary && contrastWithWhite(brand.primary) < 3) {
    return { error: 'The primary color is too light to read on white. Choose a darker one.' };
  }
  return { brand };
};
