import { useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { colors, fonts, radius, sizes } from '@/theme/tokens';
import { Icon, type IconName } from './Icon';
import { Txt } from './Text';

export interface FieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string | null;
  icon?: IconName;
  prefix?: string;
  right?: ReactNode;
  multiline?: boolean;
}

export function Field({ label, hint, error, icon, prefix, right, multiline, style, ...input }: FieldProps) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <Txt v="small" weight="medium">{label}</Txt>
      <View style={[s.input, multiline ? s.multi : null, focus ? s.focus : null, error ? s.error : null]}>
        {icon ? <Icon name={icon} size={20} color={colors.mutedDeco} /> : null}
        {prefix ? (
          <View style={s.prefix}><Txt weight="semibold" color={colors.forest}>{prefix}</Txt></View>
        ) : null}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.muted}
          multiline={multiline}
          {...input}
          onFocus={(e) => { setFocus(true); input.onFocus?.(e); }}
          onBlur={(e) => { setFocus(false); input.onBlur?.(e); }}
          style={[s.text, multiline ? { textAlignVertical: 'top', minHeight: 72 } : null, style]}
        />
        {right}
      </View>
      {error ? (
        <View style={s.msg} accessibilityRole="alert">
          <Icon name="alert" size={18} color={colors.terraInk} />
          <Txt v="small" color={colors.terraInk} style={{ flex: 1 }}>{error}</Txt>
        </View>
      ) : hint ? (
        <Txt v="caption">{hint}</Txt>
      ) : null}
    </View>
  );
}

/** Six boxes driven by one hidden input, so paste and SMS autofill work. */
export function OtpInput({ value, onChange, error, length = 6 }: { value: string; onChange: (v: string) => void; error?: boolean; length?: number }) {
  const ref = useRef<any>(null);
  return (
    <Pressable onPress={() => ref.current?.focus()} accessibilityLabel="Sign-in code" style={{ flexDirection: 'row', gap: 8 }}>
      {Array.from({ length }, (_, i) => (
        <View key={i} style={[s.otp, value.length === i ? s.focus : null, error ? s.error : null]}>
          <Txt style={{ fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.forest }}>{value[i] ?? ''}</Txt>
        </View>
      ))}
      <TextInput
        ref={ref}
        value={value}
        onChangeText={(t) => onChange(t.replace(/\D/g, '').slice(0, length))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={length}
        autoFocus
        style={s.hidden}
      />
    </Pressable>
  );
}

export function Stepper({ label, sub, value, onChange, min = 0, max = 20 }: { label: string; sub?: string; value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64 }}>
      <View style={{ flex: 1 }}>
        <Txt weight="semibold">{label}</Txt>
        {sub ? <Txt v="caption">{sub}</Txt> : null}
      </View>
      <RoundBtn icon="minus" label={`Fewer ${label.toLowerCase()}`} disabled={value <= min} onPress={() => onChange(value - 1)} />
      <Txt v="head" style={{ minWidth: 28, textAlign: 'center' }} accessibilityLiveRegion="polite">{value}</Txt>
      <RoundBtn icon="plus" label={`More ${label.toLowerCase()}`} disabled={value >= max} onPress={() => onChange(value + 1)} />
    </View>
  );
}

export function RoundBtn({ icon, label, onPress, disabled, size = 44 }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; size?: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.round, { width: size, height: size, borderRadius: size / 2 }, disabled ? { opacity: 0.35 } : null, pressed ? { transform: [{ scale: 0.92 }] } : null]}
    >
      <Icon name={icon} size={20} color={colors.forest} />
    </Pressable>
  );
}

/** Two or three tabs in a pill. */
export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={s.seg} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="tab" accessibilityState={{ selected: on }} aria-selected={on} onPress={() => onChange(o.value)} style={[s.segBtn, on ? s.segOn : null]}>
            <Txt v="small" weight={on ? 'semibold' : 'medium'} color={on ? colors.forest : colors.muted} numberOfLines={1}>{o.label}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A large selectable card with a tick, used for single and multiple choice. */
export function Choice({ title, sub, on, onPress, left }: { title: string; sub?: string; on: boolean; onPress: () => void; left?: ReactNode }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} aria-checked={on} onPress={onPress} style={({ pressed }) => [s.choice, on ? s.choiceOn : null, pressed ? { opacity: 0.85 } : null]}>
      {left}
      <View style={{ flex: 1 }}>
        <Txt weight="semibold">{title}</Txt>
        {sub ? <Txt v="caption">{sub}</Txt> : null}
      </View>
      <View style={[s.tick, on ? s.tickOn : null]}>{on ? <Icon name="check" size={16} color={colors.white} strokeWidth={2.4} /> : null}</View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  input: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: sizes.input, paddingHorizontal: 16, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md, backgroundColor: colors.white },
  multi: { alignItems: 'flex-start', paddingVertical: 12 },
  focus: { borderColor: colors.sage, shadowColor: colors.pale, shadowOpacity: 1, shadowRadius: 0, shadowOffset: { width: 0, height: 0 } },
  error: { borderColor: colors.terraInk },
  text: { flex: 1, minWidth: 0, fontFamily: fonts.sans, fontSize: 16, color: colors.charcoal, paddingVertical: 12 },
  prefix: { paddingRight: 12, borderRightWidth: 1, borderRightColor: colors.line },
  msg: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  otp: { flex: 1, height: 60, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.md, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  hidden: { position: 'absolute', opacity: 0, width: 1, height: 1 },
  round: { borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  seg: { flexDirection: 'row', padding: 4, borderRadius: radius.pill, backgroundColor: '#EFEEE8' },
  segBtn: { flex: 1, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  segOn: { backgroundColor: colors.white, shadowColor: '#2E453A', shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, padding: 16, borderRadius: radius.lg, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.white },
  choiceOn: { borderColor: colors.forest },
  tick: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center' },
  tickOn: { backgroundColor: colors.forest, borderColor: colors.forest },
});
