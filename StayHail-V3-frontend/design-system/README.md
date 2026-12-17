# StayHail V3 design system

One set of values for the mobile app (Expo / React Native) and the admin dashboard (Next.js).

| File | What it is |
| --- | --- |
| `tokens.ts` | Source of truth: colours, fonts, type scale, spacing, radius, sizes, shadows, motion. |
| `tokens.json` | The same values as JSON (generated, for other tools). |
| `web/stayhail.css` | Web version: CSS variables plus the shared component classes (`.btn`, `.chip`, `.tag`, `.card`, `.notice`, `.switch`, `.table`, `.adm-*` …). |
| `sync.mjs` | Copies `tokens.ts` into `mobile/src/theme/tokens.ts` and `web/stayhail.css` into `admin/src/styles/stayhail.css`, rebuilds `tokens.json`, and warns if a colour differs between the TS and CSS. `--check` fails if anything has drifted (use it in CI). |

Run after any change:

```bash
node design-system/sync.mjs
```

## Colour

| Token | Hex | Use |
| --- | --- | --- |
| ivory | `#F8F7F2` | Page background |
| white | `#FFFFFF` | Cards, sheets |
| sage | `#547563` | Primary buttons, positive states, live dots |
| sagePress | `#476552` | Pressed primary |
| forest | `#2E453A` | Headings, selected chips, dark buttons |
| olive | `#899B85` | Decoration only, never text |
| pale | `#E9EFE8` | Soft sections, tags, active tab pill |
| sand | `#F0EAE0` | Warm notices, price boxes, demo banner |
| charcoal | `#303A35` | Body text |
| muted | `#626A65` | Secondary text (passes 4.5:1 on ivory, white, pale and sand) |
| line / lineStrong | `#EAE9E2` / `#D9D8CF` | Borders / input borders |
| terra / terraInk / terraSoft | `#B87564` / `#9A5A4A` / `#F5E6E1` | Hearts, warnings, rejection reasons |

No dark social-media theme: reels are the only full-bleed dark surface, because the video fills the screen.

## Type

Newsreader (serif) for titles and prices, Inter (sans) for everything else. Both are free (SIL OFL);
the files are in `assets/fonts/`, and the apps load them from npm (`@expo-google-fonts/*`, `@fontsource/*`), never from a font CDN.

| Style | Font | Size / line |
| --- | --- | --- |
| display | Newsreader 400 | 38 / 41 |
| title | Newsreader 400 | 32 / 36 |
| head | Newsreader 400 | 24 / 29 |
| price · priceLg | Newsreader 500 | 26 / 29 · 36 / 38 |
| section | Inter 600 | 17 / 23 |
| body | Inter 400 | 16 / 25 |
| small | Inter 400 | 14 / 20 |
| caption | Inter 400 | 13 / 18 |
| eyebrow | Inter 600 | 14 / 19 |

## Spacing, radius, sizes

- Space: 4 · 8 · 12 · 16 · 24 · 32 · 48. Screen edge 24.
- Radius: 10 · 14 · 20 · 28 · pill.
- Touch targets ≥ 44. Buttons 52 (small 44). Inputs 56. Chips 44. Tab bar 64.

## Components

| Component | Mobile (`mobile/src/ui/`) | Admin (`admin/src/components/ui.tsx`) |
| --- | --- | --- |
| Button (primary, secondary, quiet/ghost, dark, danger) | `Button`, `IconButton` | `Button` |
| Chip / filter group | `Chip` | `Chip`, `ChipGroup` |
| Segmented control | `Segmented` | `Seg` |
| Tag, status dot, verification badge | `Tag`, `Status`, `Verification` | `Tag`, `Status` |
| Card / surface | `Card`, `Surface` | `.adm-card`, `.card` |
| Notice (info, warm, error) | `Notice` | `Notice` |
| Inputs | `Field`, `OtpInput`, `Stepper`, `Choice` | `.input`, `SearchBox`, `Switch` |
| Photo with "Demo photo" tag | `Photo` | `Photo` |
| Loading, empty, error | `Skeleton`, `EmptyState`, `ErrorState` | `Skeleton`, `Empty`, `ErrorState` |
| Sheet / modal | `Sheet` | `Modal`, `ReasonModal` |
| Toast | `ToastProvider` / `useToast` | `ToastProvider` / `useToast` |
| Navigation | `TabBar`, `TopBar`, `Progress` | `AdminShell`, `PageHead` |
| Icons (59, 24-grid, 1.75 stroke) | `Icon` | `Icon` (same paths; SVGs in `assets/icons/`) |

## Honesty rules built into the components

- `Photo` shows a **Demo photo** tag whenever there's no real image URL.
- `Verification` only says **Host ID verified** when the API says `verified`; pending shows **Host ID check in progress**.
- Prices are only shown when a host set them. No fees, wallets or payment widgets exist anywhere.
- A **Demo data** banner appears on every screen when the app runs on sample data.
