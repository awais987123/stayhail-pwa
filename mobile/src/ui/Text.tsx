import { Text, type TextProps, type TextStyle } from 'react-native';
import { colors, fonts, type as scale } from '@/theme/tokens';

export type Variant = keyof typeof scale;

const defaultColor: Partial<Record<Variant, string>> = {
  title: colors.forest,
  head: colors.forest,
  price: colors.forest,
  priceLg: colors.forest,
  caption: colors.muted,
  eyebrow: colors.muted,
  display: colors.forest,
};

export function styleFor(variant: Variant): TextStyle {
  const s = scale[variant];
  return {
    fontFamily: fonts[s.family as keyof typeof fonts],
    fontSize: s.size,
    lineHeight: s.line,
    color: defaultColor[variant] ?? colors.charcoal,
    letterSpacing: variant === 'display' || variant === 'title' ? -0.3 : 0,
    fontVariant: variant === 'price' || variant === 'priceLg' ? ['lining-nums', 'tabular-nums'] : undefined,
  };
}

export interface TxtProps extends TextProps {
  v?: Variant;
  color?: string;
  center?: boolean;
  weight?: 'regular' | 'medium' | 'semibold';
}

/** All text in the app goes through Txt so the type scale stays consistent. */
export function Txt({ v = 'body', color, center, weight, style, ...rest }: TxtProps) {
  const w: TextStyle | undefined =
    weight === 'semibold' ? { fontFamily: fonts.sansSemibold } : weight === 'medium' ? { fontFamily: fonts.sansMedium } : undefined;
  return (
    <Text
      maxFontSizeMultiplier={1.4}
      {...rest}
      style={[styleFor(v), w, color ? { color } : null, center ? { textAlign: 'center' } : null, style]}
    />
  );
}
