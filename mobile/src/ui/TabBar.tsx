import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '@/theme/tokens';
import { Icon, type IconName } from './Icon';
import { Txt } from './Text';

export interface TabItem {
  name: string; // route name in the Tabs layout
  label: string;
  icon: IconName;
  iconOn?: IconName;
  badge?: boolean;
}

/** V3 bottom navigation: icon in a pale pill when active, label below. */
export function TabBar({ state, emitter, navigateToTab, items }: { state: any; emitter?: any; navigateToTab?: (key: string) => void; navigation?: any; items: TabItem[] }) {
  const insets = useSafeAreaInsets();
  const current = state.routes[state.index]?.name;
  return (
    <View style={[s.bar, { paddingBottom: Math.max(insets.bottom, 10) }]} accessibilityRole="tablist">
      {items.map((it) => {
        const route = state.routes.find((r: any) => r.name === it.name);
        if (!route) return null;
        const on = current === it.name;
        return (
          <Pressable
            key={it.name}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            aria-selected={on}
            accessibilityLabel={it.badge ? `${it.label}, new` : it.label}
            onPress={() => {
              const e = emitter?.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (!on && !e?.defaultPrevented) navigateToTab?.(route.key);
            }}
            style={s.item}
          >
            <View style={[s.pill, on ? { backgroundColor: colors.pale } : null]}>
              <Icon name={on && it.iconOn ? it.iconOn : it.icon} size={24} color={on ? colors.forest : colors.muted} strokeWidth={on ? 2 : 1.75} />
              {it.badge ? <View style={s.badge} /> : null}
            </View>
            <Txt style={[s.label, on ? { color: colors.forest, fontFamily: fonts.sansSemibold } : null]} numberOfLines={1}>{it.label}</Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', paddingTop: 6, paddingHorizontal: 4, backgroundColor: 'rgba(255,255,255,0.97)', borderTopWidth: 1, borderTopColor: colors.line },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, height: 56 },
  pill: { width: 56, height: 30, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: fonts.sansMedium, fontSize: 13, lineHeight: 17, color: colors.muted },
  badge: { position: 'absolute', top: 2, right: 14, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.terra, borderWidth: 2, borderColor: colors.white },
});
