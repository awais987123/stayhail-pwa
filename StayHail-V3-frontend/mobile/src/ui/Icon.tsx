import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { colors } from '@/theme/tokens';

/**
 * StayHail outline icon set: 24 grid, 1.75 stroke, round ends.
 * Filled variants are only used for the active tab and for liked/saved states.
 */
const P: Record<string, string[]> = {
  back: ['M15 5l-7 7 7 7'],
  forward: ['M9 5l7 7-7 7'],
  close: ['M6 6l12 12M18 6L6 18'],
  down: ['M6 9l6 6 6-6'],
  up: ['M6 15l6-6 6 6'],
  search: ['M20 20l-4.2-4.2', 'M11 17.5a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z'],
  pin: ['M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z', 'M12 12.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z'],
  calendar: ['M6.5 5h11a3 3 0 0 1 3 3v9.5a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z', 'M3.5 10h17M8 3v4M16 3v4'],
  guests: ['M9 11.7a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z', 'M3.5 19c.8-3.2 3-4.8 5.5-4.8s4.7 1.6 5.5 4.8', 'M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.6c1.6.5 2.6 1.9 3 4.4'],
  home: ['M12 2.6 21 9.6v8a2.4 2.4 0 0 1-2.4 2.4H9.6l-4.2 3.2V20a2.4 2.4 0 0 1-2.4-2.4v-8L12 2.6Z', 'M11.4 20v-3.7a2 2 0 0 1 4 0V20'],
  explore: ['M8.5 3h7A3.5 3.5 0 0 1 19 6.5v11a3.5 3.5 0 0 1-3.5 3.5h-7A3.5 3.5 0 0 1 5 17.5v-11A3.5 3.5 0 0 1 8.5 3z', 'M10.5 9.3v5.4l4.3-2.7z'],
  trips: ['M6 7.5h12a2.5 2.5 0 0 1 2.5 2.5v7.5A2.5 2.5 0 0 1 18 20H6a2.5 2.5 0 0 1-2.5-2.5V10A2.5 2.5 0 0 1 6 7.5z', 'M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M3.5 13h17'],
  profile: ['M12 11.5a3.8 3.8 0 1 0 0-7.6 3.8 3.8 0 0 0 0 7.6z', 'M4.5 20.5c.9-3.6 3.9-5.6 7.5-5.6s6.6 2 7.5 5.6'],
  bell: ['M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 2h-14z', 'M10 20.5a2.2 2.2 0 0 0 4 0'],
  heart: ['M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z'],
  bookmark: ['M7 3.5h10a1 1 0 0 1 1 1V21l-6-4-6 4V4.5a1 1 0 0 1 1-1z'],
  share: ['M12 15V3.5M7.5 8L12 3.5 16.5 8', 'M5 12.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6.5'],
  play: ['M8 5.5v13l10.5-6.5z'],
  pause: ['M8 5v14M16 5v14'],
  muted: ['M4 9.5h3.5L12 5.5v13l-4.5-4H4z', 'M16 9.5l5 5M21 9.5l-5 5'],
  sound: ['M4 9.5h3.5L12 5.5v13l-4.5-4H4z', 'M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  plus: ['M12 5v14M5 12h14'],
  minus: ['M5 12h14'],
  shield: ['M12 3l7 3v5c0 4.4-3 8-7 9.8C8 19 5 15.4 5 11V6z', 'M9 11.8l2.1 2.1L15.2 9.8'],
  info: ['M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z', 'M12 11v5M12 8v.2'],
  alert: ['M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z', 'M12 8v4.5M12 16v.2'],
  phone: ['M6.5 3.5h2.8l1.4 4-2 1.3a11 11 0 0 0 6.5 6.5l1.3-2 4 1.4v2.8a2 2 0 0 1-2 2A15.5 15.5 0 0 1 4.5 5.5a2 2 0 0 1 2-2z'],
  message: ['M6.4 4.5h11.2a2.4 2.4 0 0 1 2.4 2.4v8.2a2.4 2.4 0 0 1-2.4 2.4h-7l-4.2 3.2v-3.2A2.4 2.4 0 0 1 4 15.1V6.9a2.4 2.4 0 0 1 2.4-2.4z'],
  bookings: ['M7.2 5.2h9.6A3.2 3.2 0 0 1 20 8.4v8.6a3.2 3.2 0 0 1-3.2 3.2H7.2A3.2 3.2 0 0 1 4 17V8.4a3.2 3.2 0 0 1 3.2-3.2z', 'M8.5 3.2v3.6M15.5 3.2v3.6M8.7 13.4l2.3 2.3 4.3-4.5'],
  places: ['M4 10.5L12 4l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z', 'M9.5 20.5v-5a2.5 2.5 0 0 1 5 0v5'],
  videos: ['M8.5 3h7A3.5 3.5 0 0 1 19 6.5v11a3.5 3.5 0 0 1-3.5 3.5h-7A3.5 3.5 0 0 1 5 17.5v-11A3.5 3.5 0 0 1 8.5 3z', 'M10.5 9.3v5.4l4.3-2.7z'],
  addVideo: ['M8.5 3h7A3.5 3.5 0 0 1 19 6.5v11a3.5 3.5 0 0 1-3.5 3.5h-7A3.5 3.5 0 0 1 5 17.5v-11A3.5 3.5 0 0 1 8.5 3z', 'M12 9v6M9 12h6'],
  send: ['M20.5 3.5L10 14M20.5 3.5l-6.5 17-4-6.5-6.5-4z'],
  edit: ['M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z'],
  camera: ['M4 8.5A2.5 2.5 0 0 1 6.5 6h1.8l1.4-2h4.6l1.4 2h1.8A2.5 2.5 0 0 1 20 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5z', 'M12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z'],
  lock: ['M6.5 10.5h11a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19v-7a1.5 1.5 0 0 1 1.5-1.5z', 'M8 10.5V8a4 4 0 0 1 8 0v2.5'],
  bed: ['M3.5 18.5v-11M3.5 14h17v4.5M20.5 14v-2.5a3 3 0 0 0-3-3H11V14', 'M7 12a1.6 1.6 0 1 0 0-3.2A1.6 1.6 0 0 0 7 12z'],
  sliders: ['M4 7h10M18 7h2M4 17h4M12 17h8', 'M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM10 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'],
  help: ['M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z', 'M9.7 9.5a2.4 2.4 0 0 1 4.6.9c0 1.6-2.3 2.1-2.3 3.4M12 16.8v.2'],
  globe: ['M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z', 'M3.5 12h17M12 3.5c2.3 2.4 3.4 5.2 3.4 8.5s-1.1 6.1-3.4 8.5c-2.3-2.4-3.4-5.2-3.4-8.5S9.7 5.9 12 3.5z'],
  doc: ['M7 3.5h7l4 4V20.5H6.5V3.5z', 'M14 3.5V8h4M9 12h6M9 15.5h6'],
  swap: ['M7 7.5h11.5l-3-3M17 16.5H5.5l3 3'],
  logout: ['M14 4.5H6.5A1.5 1.5 0 0 0 5 6v12a1.5 1.5 0 0 0 1.5 1.5H14', 'M10 12h10M17 8.5l3.5 3.5-3.5 3.5'],
  trash: ['M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13'],
  eye: ['M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z', 'M12 14.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6z'],
  clock: ['M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z', 'M12 7.5V12l3 2'],
  upload: ['M12 15.5V4M7.5 8.5L12 4l4.5 4.5', 'M4.5 15v3.5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5V15'],
  heat: ['M12 21c-3.6 0-6-2.4-6-5.6 0-3.5 3-5.4 3.6-9.4 2.3 1.5 3.4 3.4 3.4 5.4 1-.6 1.7-1.6 2-3 1.9 1.6 3 4 3 6.4C18 18.6 15.6 21 12 21z'],
  car: ['M5 16.5V12l1.8-4.6A2 2 0 0 1 8.7 6h6.6a2 2 0 0 1 1.9 1.4L19 12v4.5', 'M3.5 16.5h17v2h-17zM5 12h14M7.5 18.5v1.5M16.5 18.5v1.5'],
  drop: ['M12 21a5.5 5.5 0 0 0 5.5-5.5C17.5 11 12 3.5 12 3.5S6.5 11 6.5 15.5A5.5 5.5 0 0 0 12 21z'],
  wifi: ['M3.5 9.5a12 12 0 0 1 17 0M6.5 12.8a7.8 7.8 0 0 1 11 0M9.6 16a3.4 3.4 0 0 1 4.8 0M12 19.2v.1'],
  kitchen: ['M6 3.5v8M4 3.5v5a2 2 0 0 0 4 0v-5M6 11.5v9M16 20.5v-17c2.2 1 3.5 3.5 3.5 7h-3.5'],
  coffee: ['M4.5 9h12v5.5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5z', 'M16.5 10.5h1.3a2.2 2.2 0 0 1 0 4.4h-1.3M8 3.5v2.5M12 3.5v2.5'],
  filter: ['M4 6h16M7 12h10M10 18h4'],
};

const FILLED = new Set(['play', 'homeFilled']);

export type IconName = keyof typeof P | 'homeFilled' | 'heartFilled' | 'bookmarkFilled';

export function Icon({ name, size = 24, color = colors.charcoal, strokeWidth = 1.75 }: { name: IconName; size?: number; color?: string; strokeWidth?: number }) {
  if (name === 'homeFilled') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d="M12 2.6 21 9.6v8a2.4 2.4 0 0 1-2.4 2.4H9.6l-4.2 3.2V20a2.4 2.4 0 0 1-2.4-2.4v-8L12 2.6Z" fill={color} stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
        <Path d="M11.4 21v-4.7a2 2 0 0 1 4 0V21Z" fill={colors.pale} />
      </Svg>
    );
  }
  if (name === 'heartFilled' || name === 'bookmarkFilled') {
    const d = P[name === 'heartFilled' ? 'heart' : 'bookmark'];
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        {d.map((p, i) => <Path key={i} d={p} fill={color} stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round" />)}
      </Svg>
    );
  }
  const d = P[name] ?? P.info;
  const fill = FILLED.has(name) ? color : 'none';
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {d.map((p, i) => (
        <Path key={i} d={p} fill={fill} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>
  );
}

/** The StayHail mark: a home with a speech-bubble tail. */
export function BrandMark({ size = 26, color = colors.sage }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32">
      <Path fill={color} fillRule="evenodd" d="M16 2.5 29 13v11a3 3 0 0 1-3 3H12l-5.5 4.5V27H6a3 3 0 0 1-3-3V13L16 2.5Zm-1.5 24.5h4v-6a2 2 0 0 0-4 0V27Z" />
    </Svg>
  );
}

export const amenityIcon = (a: string): IconName => {
  const k = a.toLowerCase();
  if (k.includes('heat')) return 'heat';
  if (k.includes('park')) return 'car';
  if (k.includes('water')) return 'drop';
  if (k.includes('wi')) return 'wifi';
  if (k.includes('kitchen')) return 'kitchen';
  if (k.includes('breakfast')) return 'coffee';
  return 'check';
};

// Re-exported for screens that draw small shapes inline.
export { Circle, Path, Rect, Svg };
