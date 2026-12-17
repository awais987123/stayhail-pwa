import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, fonts, radius, shadow, sizes } from '@/theme/tokens';
import { initials } from '@/lib/format';
import type { VerificationStatus } from '@/api/types';
import { Icon, type IconName } from './Icon';
import { Txt } from './Text';

export function Card({ children, style, raised, onPress, accessibilityLabel }: { children: ReactNode; style?: StyleProp<ViewStyle>; raised?: boolean; onPress?: () => void; accessibilityLabel?: string }) {
  const body = [s.card, raised ? shadow.raised : shadow.card, style];
  if (!onPress) return <View style={body}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={({ pressed }) => [body, pressed ? s.pressed : null]}>
      {children}
    </Pressable>
  );
}

export function Surface({ tone = 'pale', children, style, onPress, accessibilityLabel }: { tone?: 'pale' | 'sand'; children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accessibilityLabel?: string }) {
  const body = [s.surface, { backgroundColor: tone === 'pale' ? colors.pale : colors.sand }, style];
  if (!onPress) return <View style={body}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={({ pressed }) => [body, pressed ? s.pressed : null]}>
      {children}
    </Pressable>
  );
}

export function Row({ children, gap = 8, style, align = 'center' }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle>; align?: ViewStyle['alignItems'] }) {
  return <View style={[{ flexDirection: 'row', alignItems: align, gap }, style]}>{children}</View>;
}

export const Divider = ({ style }: { style?: StyleProp<ViewStyle> }) => <View style={[{ height: 1, backgroundColor: colors.line }, style]} />;

export function Chip({ label, on, onPress, icon }: { label: string; on?: boolean; onPress?: () => void; icon?: IconName }) {
  return (
    <Pressable
      // A chip with an on/off state is a toggle (announced "checked"); without one it is a plain action.
      accessibilityRole={on === undefined ? 'button' : 'checkbox'}
      accessibilityState={on === undefined ? undefined : { checked: on }}
      aria-checked={on === undefined ? undefined : on}
      onPress={onPress}
      style={({ pressed }) => [s.chip, on ? s.chipOn : null, pressed ? s.pressed : null]}
    >
      {icon ? <Icon name={icon} size={18} color={on ? colors.white : colors.charcoal} /> : null}
      <Txt style={[s.chipText, on ? { color: colors.white } : null]}>{label}</Txt>
    </Pressable>
  );
}

type TagTone = 'pale' | 'sand' | 'line' | 'white' | 'err';
export function Tag({ label, tone = 'pale', icon }: { label: string; tone?: TagTone; icon?: IconName }) {
  const bg = { pale: colors.pale, sand: colors.sand, line: colors.white, white: 'rgba(255,255,255,0.92)', err: colors.terraSoft }[tone];
  const fg = tone === 'sand' ? colors.sandInk : tone === 'err' ? colors.terraInk : colors.forest;
  return (
    <View style={[s.tag, { backgroundColor: bg }, tone === 'line' ? { borderWidth: 1, borderColor: colors.lineStrong } : null]}>
      {icon ? <Icon name={icon} size={16} color={fg} /> : null}
      <Txt style={[s.tagText, { color: fg }]}>{label}</Txt>
    </View>
  );
}

/** A coloured dot and a short state, e.g. "Receiving offers". `live` pulses. */
export function Status({ label, tone = 'ok', live }: { label: string; tone?: 'ok' | 'muted' | 'warn'; live?: boolean }) {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!live) return;
    const loop = Animated.loop(Animated.timing(pulse, { toValue: 1, duration: 2200, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [live, pulse]);
  const dot = tone === 'muted' ? '#A3A9A5' : tone === 'warn' ? colors.terra : colors.sage;
  const fg = tone === 'muted' ? colors.muted : tone === 'warn' ? colors.terraInk : colors.forest;
  return (
    <View style={s.status} accessibilityLabel={label}>
      <View style={{ width: 8, height: 8 }}>
        {live ? (
          <Animated.View
            style={[s.dot, { backgroundColor: dot, position: 'absolute', opacity: pulse.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0.5, 0, 0] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] }) }] }]}
          />
        ) : null}
        <View style={[s.dot, { backgroundColor: dot }]} />
      </View>
      <Txt v="small" weight="medium" color={fg}>{label}</Txt>
    </View>
  );
}

/** Verification is only ever shown from the host's real status. */
export function Verification({ status, long, onPhoto }: { status: VerificationStatus; long?: boolean; onPhoto?: boolean }) {
  if (status === 'verified') {
    const text = long ? 'ID verified by StayHail' : 'Host ID verified';
    if (onPhoto) return <Tag label={text} tone="white" icon="shield" />;
    return (
      <View style={s.status}>
        <Icon name="shield" size={18} color={colors.sage} />
        <Txt v="small" weight="medium" color={colors.forest}>{text}</Txt>
      </View>
    );
  }
  if (status === 'pending') return onPhoto ? null : <Txt v="small" color={colors.muted}>Host ID check in progress</Txt>;
  return null;
}

export function Avatar({ name, size = 44, tone = 'pale' }: { name: string | null | undefined; size?: number; tone?: 'pale' | 'sand' }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: tone === 'pale' ? colors.pale : colors.sand, alignItems: 'center', justifyContent: 'center' }}>
      <Txt style={{ fontFamily: size > 52 ? fonts.serif : fonts.sansSemibold, fontSize: size > 52 ? size * 0.4 : 15, lineHeight: size > 52 ? size * 0.48 : 20, color: colors.forest }}>{initials(name)}</Txt>
    </View>
  );
}

export function Notice({ tone = 'info', children, icon }: { tone?: 'info' | 'error' | 'success' | 'warm'; children: ReactNode; icon?: IconName }) {
  const bg = { info: colors.pale, success: colors.pale, error: colors.terraSoft, warm: colors.sand }[tone];
  const fg = tone === 'error' ? colors.terraInk : tone === 'warm' ? colors.sandInk : colors.forest;
  return (
    <View style={[s.notice, { backgroundColor: bg }]} accessibilityRole={tone === 'error' ? 'alert' : undefined}>
      <Icon name={icon ?? (tone === 'error' ? 'alert' : tone === 'success' ? 'check' : 'info')} size={20} color={fg} />
      <View style={{ flex: 1 }}>{typeof children === 'string' ? <Txt v="small" color={fg}>{children}</Txt> : children}</View>
    </View>
  );
}

export function SectionHead({ title, sub, action, onAction }: { title: string; sub?: string; action?: string; onAction?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Txt v="head" accessibilityRole="header">{title}</Txt>
        {sub ? <Txt v="small" color={colors.muted} style={{ marginTop: 4 }}>{sub}</Txt> : null}
      </View>
      {action ? <LinkText label={action} onPress={onAction} /> : null}
    </View>
  );
}

export function LinkText({ label, onPress, color = colors.sage }: { label: string; onPress?: () => void; color?: string }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} hitSlop={10} style={{ minHeight: sizes.touch, justifyContent: 'center' }}>
      <Txt v="small" weight="semibold" color={color}>{label}</Txt>
    </Pressable>
  );
}

export function ListIcon({ name, tone = 'pale' }: { name: IconName; tone?: 'pale' | 'white' | 'sand' }) {
  return (
    <View style={[s.listIco, { backgroundColor: tone === 'pale' ? colors.pale : tone === 'sand' ? colors.sand : colors.white }]}>
      <Icon name={name} size={20} color={colors.forest} />
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line },
  surface: { borderRadius: radius.lg },
  pressed: { transform: [{ scale: 0.985 }], opacity: 0.96 },
  chip: { height: sizes.chip, paddingHorizontal: 18, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.white, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  chipOn: { backgroundColor: colors.forest, borderColor: colors.forest },
  chipText: { fontFamily: fonts.sansMedium, fontSize: 15, lineHeight: 20, color: colors.charcoal },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 30, paddingHorizontal: 12, paddingVertical: 4, borderRadius: radius.pill, alignSelf: 'flex-start' },
  tagText: { fontFamily: fonts.sansMedium, fontSize: 13, lineHeight: 17 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  notice: { flexDirection: 'row', gap: 12, padding: 14, paddingRight: 16, borderRadius: radius.md, alignItems: 'flex-start' },
  listIco: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});

/** Looks like a small secondary button inside a card that is itself pressable. */
export function ActionPill({ label, dark }: { label: string; dark?: boolean }) {
  return (
    <View style={{ height: 44, paddingHorizontal: 18, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: dark ? colors.sage : colors.white, borderWidth: dark ? 0 : 1, borderColor: colors.lineStrong }}>
      <Txt v="small" weight="semibold" color={dark ? colors.white : colors.forest}>{label}</Txt>
    </View>
  );
}
