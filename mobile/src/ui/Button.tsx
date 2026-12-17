import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import * as Haptics from 'expo-haptics';
import { colors, fonts, radius, shadow, sizes } from '@/theme/tokens';
import { Icon, type IconName } from './Icon';
import { Txt } from './Text';

type Kind = 'primary' | 'secondary' | 'ghost' | 'dark' | 'danger' | 'white';

export interface ButtonProps {
  label: string;
  onPress?: () => void;
  kind?: Kind;
  small?: boolean;
  block?: boolean;
  icon?: IconName;
  loading?: boolean;
  loadingLabel?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}

const fg: Record<Kind, string> = {
  primary: colors.white, secondary: colors.forest, ghost: colors.forest, dark: colors.white, danger: colors.terraInk, white: colors.forest,
};

export function Button({ label, onPress, kind = 'primary', small, block, icon, loading, loadingLabel, disabled, style, accessibilityHint }: ButtonProps) {
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={loading && loadingLabel ? loadingLabel : label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      aria-busy={!!loading}
      disabled={off}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress?.();
      }}
      style={({ pressed }) => [
        s.base,
        small ? s.small : null,
        block ? s.block : null,
        s[kind],
        kind === 'primary' && !off ? shadow.button : null,
        disabled && !loading ? s.off : null,
        pressed && !off ? s.pressed : null,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={fg[kind]} />
      ) : icon ? (
        <Icon name={icon} size={20} color={disabled ? colors.muted : fg[kind]} />
      ) : null}
      <Txt numberOfLines={1} style={[s.label, small ? s.labelSmall : null, { color: disabled && !loading ? colors.muted : fg[kind] }]}>
        {loading && loadingLabel ? loadingLabel : label}
      </Txt>
    </Pressable>
  );
}

/** Round icon-only button used in top bars and on photos. */
export function IconButton({
  name, label, onPress, onPhoto, plain, size = 44, color, badge,
}: { name: IconName; label: string; onPress?: () => void; onPhoto?: boolean; plain?: boolean; size?: number; color?: string; badge?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        { width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' },
        plain ? null : onPhoto ? s.onPhoto : s.iconCard,
        pressed ? { transform: [{ scale: 0.94 }] } : null,
      ]}
    >
      <Icon name={name} size={22} color={color ?? colors.charcoal} />
      {badge ? <View style={s.badge} /> : null}
    </Pressable>
  );
}

const s = StyleSheet.create({
  base: {
    height: sizes.button, paddingHorizontal: 24, borderRadius: radius.pill, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: 8, alignSelf: 'flex-start',
  },
  small: { height: sizes.buttonSmall, paddingHorizontal: 18 },
  block: { alignSelf: 'stretch' },
  primary: { backgroundColor: colors.sage },
  secondary: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.lineStrong },
  ghost: { backgroundColor: 'transparent' },
  dark: { backgroundColor: colors.forest },
  danger: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.lineStrong },
  white: { backgroundColor: colors.white },
  off: { backgroundColor: colors.line, borderColor: colors.line, shadowOpacity: 0, elevation: 0 },
  pressed: { transform: [{ scale: 0.97 }], opacity: 0.94 },
  label: { fontFamily: fonts.sansSemibold, fontSize: 16, lineHeight: 20 },
  labelSmall: { fontSize: 15 },
  iconCard: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line },
  onPhoto: { backgroundColor: 'rgba(255,255,255,0.92)' },
  badge: { position: 'absolute', top: 9, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.terra, borderWidth: 2, borderColor: colors.white },
});
