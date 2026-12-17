import type { ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { colors, radius, sizes } from '@/theme/tokens';
import { API_MODE } from '@/api/client';
import { IconButton } from './Button';
import { Icon, type IconName } from './Icon';
import { Txt } from './Text';

export interface ScreenProps {
  children: ReactNode;
  /** content pinned to the bottom, e.g. the main action */
  footer?: ReactNode;
  top?: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  bg?: string;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
  /** set when the screen draws its own content under the status bar (photo headers) */
  edgeToEdge?: boolean;
}

export function Screen({ children, footer, top, scroll = true, padded = true, bg = colors.ivory, refreshing, onRefresh, contentStyle, edgeToEdge }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const body = [padded ? { paddingHorizontal: sizes.screenEdge } : null, { paddingBottom: footer ? 24 : 32 }, contentStyle];
  return (
    <View style={{ flex: 1, backgroundColor: bg, paddingTop: edgeToEdge ? 0 : insets.top }}>
      <DemoBanner />
      {top}
      {scroll ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={body}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.sage} /> : undefined}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, body]}>{children}</View>
      )}
      {footer ? <Footer>{footer}</Footer> : null}
    </View>
  );
}

export function Footer({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>{children}</View>;
}

/** Back button on the left, optional centre text and right content. */
export function TopBar({ title, right, onBack, back = true, closeIcon }: { title?: ReactNode; right?: ReactNode; onBack?: () => void; back?: boolean; closeIcon?: boolean }) {
  return (
    <View style={s.topbar}>
      {back ? (
        <IconButton plain name={closeIcon ? 'close' : 'back'} label={closeIcon ? 'Close' : 'Back'} onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))} />
      ) : (
        <View style={{ width: 44 }} />
      )}
      <View style={{ flex: 1, alignItems: 'center' }}>{typeof title === 'string' ? <Txt v="small" weight="medium" color={colors.muted}>{title}</Txt> : title}</View>
      <View style={{ minWidth: 44, alignItems: 'flex-end' }}>{right}</View>
    </View>
  );
}

/** Step bar for multi-step flows: "Step 3 of 6". */
export function Progress({ step, total }: { step: number; total: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: sizes.screenEdge, paddingBottom: 8 }} accessibilityLabel={`Step ${step} of ${total}`}>
      {Array.from({ length: total }, (_, i) => (
        <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i < step ? colors.sage : colors.line }} />
      ))}
    </View>
  );
}

export interface ListRowProps {
  title: string;
  sub?: string;
  icon?: IconName;
  left?: ReactNode;
  right?: ReactNode;
  value?: string;
  onPress?: () => void;
  chevron?: boolean;
  danger?: boolean;
  last?: boolean;
}

export function ListRow({ title, sub, icon, left, right, value, onPress, chevron = !!onPress, danger, last }: ListRowProps) {
  const inner = (
    <>
      {left ?? (icon ? <View style={s.rowIco}><Icon name={icon} size={20} color={danger ? colors.terraInk : colors.forest} /></View> : null)}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt v="body" color={danger ? colors.terraInk : colors.charcoal}>{title}</Txt>
        {sub ? <Txt v="caption">{sub}</Txt> : null}
      </View>
      {value ? <Txt v="small" color={colors.muted}>{value}</Txt> : null}
      {right}
      {chevron ? <Icon name="forward" size={20} color={colors.mutedDeco} /> : null}
    </>
  );
  const style = [s.row, last ? null : s.rowLine];
  if (!onPress) return <View style={style}>{inner}</View>;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [style, pressed ? { opacity: 0.6 } : null]}>
      {inner}
    </Pressable>
  );
}

/** Price breakdown. Rows are label/value; the last line is the total. */
export function Bill({ rows, totalLabel, total, tone = 'pale' }: { rows: [string, string][]; totalLabel: string; total: string; tone?: 'pale' | 'sand' }) {
  return (
    <View style={[s.bill, { backgroundColor: tone === 'pale' ? colors.pale : colors.sand }]}>
      {rows.map(([a, b]) => (
        <View key={a} style={s.billRow}>
          <Txt v="small" color={colors.forest} style={{ flex: 1 }}>{a}</Txt>
          <Txt v="small" color={colors.forest}>{b}</Txt>
        </View>
      ))}
      <View style={[s.billRow, s.billTotal, { borderColor: tone === 'pale' ? '#D5E0D4' : '#E2D9CB' }]}>
        <Txt v="body" weight="semibold" style={{ flex: 1 }}>{totalLabel}</Txt>
        <Txt v="price">{total}</Txt>
      </View>
    </View>
  );
}

/** Shown on every screen while the app runs on built-in sample data. */
export function DemoBanner() {
  if (API_MODE !== 'demo') return null;
  return (
    <View style={s.demo} accessibilityRole="text">
      <Txt v="caption" color={colors.sandInk} center>Demo data: not connected to the StayHail API</Txt>
    </View>
  );
}

export function Pad({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ paddingHorizontal: sizes.screenEdge }, style]}>{children}</View>;
}

const s = StyleSheet.create({
  footer: { paddingHorizontal: sizes.screenEdge, paddingTop: 12, backgroundColor: colors.ivory, borderTopWidth: 1, borderTopColor: colors.line, gap: 8 },
  topbar: { height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 4 },
  rowIco: { width: 36, alignItems: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10 },
  rowLine: { borderBottomWidth: 1, borderBottomColor: colors.line },
  bill: { borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 6 },
  billRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  billTotal: { borderTopWidth: 1, paddingTop: 12, marginTop: 4 },
  demo: { backgroundColor: colors.sand, paddingVertical: 4, paddingHorizontal: 12 },
});
