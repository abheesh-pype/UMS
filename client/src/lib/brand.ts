/** A university's brand colours, applied by overriding the theme variables. */
export interface Brand { primary?: string | null; sidebar?: string | null; }

export const DEFAULT_PRIMARY = '#ef5944';
export const DEFAULT_SIDEBAR = '#161b2c';

const STYLE_ID = 'university-brand';
const HEX = /^#[0-9a-f]{6}$/i;

const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const contrast = (a: string, b: string) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
};

/** White text where it is readable, otherwise dark. */
export const textOn = (hex: string) => (contrast(hex, '#ffffff') >= 3 ? '#ffffff' : '#111827');

const hsl = (hex: string) => {
  const [r, g, b] = rgb(hex);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const l = (max + min) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = !d ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: Math.round(h * 60), s: Math.round(s * 100), l: Math.round(l * 100) };
};

const value = ({ h, s, l }: { h: number; s: number; l: number }) => `${h} ${s}% ${Math.min(100, Math.max(0, l))}%`;

const css = ({ primary, sidebar }: Brand) => {
  const main = primary && HEX.test(primary) ? primary : null;
  const side = sidebar && HEX.test(sidebar) ? sidebar : null;
  if (!main && !side) return '';

  const background = side || DEFAULT_SIDEBAR;
  const sideText = textOn(background);
  // If the primary would vanish into the sidebar, highlight with the sidebar's text colour instead
  const highlight = contrast(main || DEFAULT_PRIMARY, background) >= 1.8 ? main || DEFAULT_PRIMARY : sideText;

  const shared = [
    `--sidebar-primary:${value(hsl(highlight))}`,
    `--sidebar-primary-foreground:${value(hsl(textOn(highlight)))}`,
    `--sidebar-ring:${value(hsl(highlight))}`,
  ];
  if (side) {
    const base = hsl(side);
    const step = sideText === '#ffffff' ? 7 : -7;
    shared.push(
      `--sidebar-background:${value(base)}`,
      `--sidebar-foreground:${value(hsl(sideText))}`,
      `--sidebar-accent:${value({ ...base, l: base.l + step })}`,
      `--sidebar-accent-foreground:${value(hsl(sideText))}`,
      `--sidebar-border:${value({ ...base, l: base.l + step })}`,
    );
  }

  const theme = (lift: boolean) => {
    if (!main) return [];
    const colour = hsl(main);
    // Dark pages need a lighter shade to stay visible
    const shade = lift ? { ...colour, l: Math.max(colour.l, 62) } : colour;
    const text = lift && shade.l !== colour.l ? '#111827' : textOn(main);
    return [`--primary:${value(shade)}`, `--primary-foreground:${value(hsl(text))}`, `--ring:${value(shade)}`];
  };

  return `:root:root{${[...theme(false), ...shared].join(';')}}:root.dark{${[...theme(true), ...shared].join(';')}}`;
};

/** Applies the colours to the whole page. Pass nothing to return to the defaults. */
export const applyBrand = (brand?: Brand | null) => {
  document.getElementById(STYLE_ID)?.remove();
  const rules = brand ? css(brand) : '';
  if (!rules) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = rules;
  document.head.appendChild(style);
};

// The signed-in user's university is remembered, so a refresh starts in its colors
const REMEMBERED = 'universityBrand';

export interface University { userId: string; name: string; logo?: string | null; brand?: Brand; }

export const recallUniversity = (userId?: string): University | null => {
  try {
    const saved: University | null = JSON.parse(localStorage.getItem(REMEMBERED) || 'null');
    return saved && (!userId || saved.userId === userId) ? saved : null;
  } catch {
    return null;
  }
};

/** Takes the /auth/me result, applies its colors at once and remembers them. */
export const rememberUniversity = (me: any): University | null => {
  const university = me?.organization
    ? { userId: me.id, name: me.organization.name, logo: me.organization.logo, brand: me.brand }
    : null;
  applyBrand(university?.brand);
  try {
    if (university) localStorage.setItem(REMEMBERED, JSON.stringify(university));
    else localStorage.removeItem(REMEMBERED);
  } catch {
    // A large logo may not fit; the colors are then fetched again next time
    localStorage.removeItem(REMEMBERED);
  }
  return university;
};

export const forgetUniversity = () => {
  localStorage.removeItem(REMEMBERED);
  applyBrand(null);
};
