import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, radius } from '@/theme/tokens';
import { Txt } from './Text';

/**
 * Openly licensed stand-in photos (Pexels / Unsplash) for places that have no
 * photos of their own yet. They are NOT the listed places, so every one is
 * shown with a "Demo photo" tag. See assets/demo/CREDITS.md.
 */
const DEMO = {
  'lodge-wide': require('../../assets/demo/lodge-wide.webp'),
  'lodge-left': require('../../assets/demo/lodge-left.webp'),
  'lodge-right': require('../../assets/demo/lodge-right.webp'),
  'lodge-tall': require('../../assets/demo/lodge-tall.webp'),
  valley: require('../../assets/demo/valley.webp'),
  peaks: require('../../assets/demo/peaks.webp'),
  'peaks-tall': require('../../assets/demo/peaks-tall.webp'),
  forest: require('../../assets/demo/forest.webp'),
  'bedroom-view': require('../../assets/demo/bedroom-view.webp'),
  'aframe-view': require('../../assets/demo/aframe-view.webp'),
  'bedroom-warm': require('../../assets/demo/bedroom-warm.webp'),
  'bedroom-city': require('../../assets/demo/bedroom-city.webp'),
  lounge: require('../../assets/demo/lounge.webp'),
  'cabin-tall': require('../../assets/demo/cabin-tall.webp'),
  'dining-tall': require('../../assets/demo/dining-tall.webp'),
  'lake-tall': require('../../assets/demo/lake-tall.webp'),
  'trail-tall': require('../../assets/demo/trail-tall.webp'),
} as const;
export type DemoKey = keyof typeof DEMO;

const WIDE: DemoKey[] = ['lodge-wide', 'bedroom-view', 'bedroom-warm', 'lodge-right', 'aframe-view', 'lounge', 'bedroom-city', 'lodge-left', 'forest'];
const TALL: DemoKey[] = ['lodge-tall', 'cabin-tall', 'trail-tall', 'peaks-tall', 'dining-tall', 'lake-tall'];
const PLACES: Record<string, DemoKey> = { murree: 'lodge-left', hunza: 'peaks', skardu: 'forest', naran: 'lodge-right', 'nathia gali': 'valley' };

const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

/** A stable demo photo for a place, so the same stay always shows the same stand-in. */
export function demoFor(seed: string, index = 0, tall = false): DemoKey {
  const list = tall ? TALL : WIDE;
  return list[(hash(seed) + index) % list.length];
}
export const demoForCity = (city: string): DemoKey => PLACES[city.toLowerCase()] ?? demoFor(city);

export interface PhotoProps {
  /** The real image URL. When missing, a demo photo is shown with a tag. */
  uri?: string | null;
  demo?: DemoKey;
  alt: string;
  style?: StyleProp<ViewStyle>;
  rounded?: number;
  /** where the demo tag sits; 'none' only for thumbnails next to a tagged photo */
  tag?: 'tl' | 'tr' | 'bl' | 'none';
  tagOffset?: number;
  shade?: 'none' | 'low' | 'top' | 'full';
  children?: ReactNode;
}

export function Photo({ uri, demo = 'lodge-wide', alt, style, rounded = radius.lg, tag = 'tl', tagOffset = 12, shade = 'none', children }: PhotoProps) {
  const isDemo = !uri;
  const pos =
    tag === 'tr' ? { top: tagOffset, right: 12 } : tag === 'bl' ? { bottom: 12, left: 12 } : { top: tagOffset, left: 12 };
  return (
    <View style={[{ overflow: 'hidden', borderRadius: rounded, backgroundColor: colors.photoFallback }, style]}>
      <Image
        source={isDemo ? DEMO[demo] : { uri }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        transition={250}
        accessible
        accessibilityLabel={isDemo ? `Demo photo: ${alt}` : alt}
      />
      {shade === 'low' || shade === 'full' ? (
        <LinearGradient colors={['rgba(20,30,25,0)', 'rgba(20,30,25,0.78)']} locations={[0.35, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      ) : null}
      {shade === 'top' || shade === 'full' ? (
        <LinearGradient colors={['rgba(20,30,25,0.42)', 'rgba(20,30,25,0)']} locations={[0, 0.36]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      ) : null}
      {isDemo && tag !== 'none' ? (
        <View style={[s.tag, pos]} pointerEvents="none">
          <Txt style={s.tagText}>Demo photo</Txt>
        </View>
      ) : null}
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  tag: { position: 'absolute', zIndex: 3, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: 'rgba(24,33,28,0.55)' },
  tagText: { color: '#FFFFFF', fontSize: 12, lineHeight: 16, fontFamily: 'Inter_500Medium' },
});
