/**
 * StayHail V3 design tokens — the single source of truth.
 *
 * mobile/src/theme/tokens.ts is a copy of this file. The web (admin) uses the same
 * values as CSS variables in design-system/web/stayhail.css (copied to
 * admin/src/styles/stayhail.css). Run `node design-system/sync.mjs` after editing.
 */

export const colors = {
  ivory: '#F8F7F2', // page background
  white: '#FFFFFF', // cards, sheets
  sage: '#547563', // primary actions, positive states
  sagePress: '#476552',
  forest: '#2E453A', // headings, selected states
  olive: '#899B85', // decoration only, never text
  pale: '#E9EFE8', // soft sections, tags
  sand: '#F0EAE0', // warm sections, notices
  sandInk: '#574636',
  charcoal: '#303A35', // body text
  muted: '#626A65', // secondary text (4.5:1 on ivory, white, pale and sand)
  mutedDeco: '#7B827D', // icons and decoration only
  line: '#EAE9E2', // soft borders
  lineStrong: '#D9D8CF', // input and control borders
  terra: '#B87564', // accent dots, hearts, large shapes
  terraInk: '#9A5A4A', // terracotta text (4.5:1)
  terraSoft: '#F5E6E1',
  scrim: 'rgba(28, 38, 32, 0.42)',
  photoFallback: '#C7CFC3',
} as const;

export const fonts = {
  serif: 'Newsreader_400Regular',
  serifMedium: 'Newsreader_500Medium',
  sans: 'Inter_400Regular',
  sansMedium: 'Inter_500Medium',
  sansSemibold: 'Inter_600SemiBold',
  /** Web font-family stacks used by the admin dashboard. */
  webSerif: '"Newsreader", Georgia, "Times New Roman", serif',
  webSans: '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
} as const;

/** Type scale: size / line height in px. Smallest text is 13px. */
export const type = {
  display: { size: 38, line: 41, family: 'serif' },
  title: { size: 32, line: 36, family: 'serif' },
  head: { size: 24, line: 29, family: 'serif' },
  price: { size: 26, line: 29, family: 'serifMedium' },
  priceLg: { size: 36, line: 38, family: 'serifMedium' },
  section: { size: 17, line: 23, family: 'sansSemibold' },
  body: { size: 16, line: 25, family: 'sans' },
  small: { size: 14, line: 20, family: 'sans' },
  caption: { size: 13, line: 18, family: 'sans' },
  eyebrow: { size: 14, line: 19, family: 'sansSemibold' },
} as const;

/** 8-point spacing. Screen edges are 24. */
export const space = { xxs: 4, xs: 8, sm: 12, md: 16, lg: 24, xl: 32, xxl: 48 } as const;

export const radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;

export const sizes = {
  screenEdge: 24,
  button: 52,
  buttonSmall: 44,
  input: 56,
  chip: 44,
  touch: 44, // minimum touch target
  tabBar: 64,
} as const;

export const shadow = {
  /** cards at rest */
  card: { shadowColor: '#2E453A', shadowOpacity: 0.06, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  /** raised cards and the search card */
  raised: { shadowColor: '#2E453A', shadowOpacity: 0.1, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 6 },
  /** primary buttons */
  button: { shadowColor: '#547563', shadowOpacity: 0.22, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 3 },
  /** sheets and toasts */
  sheet: { shadowColor: '#2E453A', shadowOpacity: 0.18, shadowRadius: 40, shadowOffset: { width: 0, height: 18 }, elevation: 12 },
} as const;

export const motion = { fast: 150, base: 250, slow: 450 } as const;

export const tokens = { colors, fonts, type, space, radius, sizes, shadow, motion };
export default tokens;
