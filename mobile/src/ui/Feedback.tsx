import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Modal, Pressable, StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadow } from '@/theme/tokens';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Txt } from './Text';

/** Pulsing placeholder while content loads. */
export function Skeleton({ width = '100%', height = 16, r = 8, style }: { width?: DimensionValue; height?: number; r?: number; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(v, { toValue: 0.5, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return <Animated.View style={[{ width, height, borderRadius: r, backgroundColor: '#ECEAE3', opacity: v }, style]} />;
}

export function CardSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <View style={{ gap: 10, padding: 18, borderRadius: radius.lg, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line }}>
      <Skeleton width="45%" height={14} />
      {Array.from({ length: lines }, (_, i) => <Skeleton key={i} width={i === lines - 1 ? '60%' : '100%'} />)}
    </View>
  );
}

export function EmptyState({ icon = 'info', title, body, action, onAction }: { icon?: IconName; title: string; body?: string; action?: string; onAction?: () => void }) {
  return (
    <View style={s.empty}>
      <View style={s.emptyIco}><Icon name={icon} size={26} color={colors.forest} /></View>
      <Txt v="head" center>{title}</Txt>
      {body ? <Txt v="small" color={colors.muted} center style={{ maxWidth: 300 }}>{body}</Txt> : null}
      {action ? <Button label={action} onPress={onAction} small style={{ marginTop: 8, alignSelf: 'center' }} /> : null}
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : 'Something went wrong.';
  return <EmptyState icon="alert" title="That didn't load" body={msg} action={onRetry ? 'Try again' : undefined} onAction={onRetry} />;
}

export function Loading({ label = 'Loading' }: { label?: string }) {
  return (
    <View style={{ padding: 40, alignItems: 'center', gap: 12 }} accessibilityLabel={label}>
      <ActivityIndicator color={colors.sage} />
    </View>
  );
}

/* ---------- toast ---------- */

const ToastCtx = createContext<(msg: string, icon?: IconName) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<{ text: string; icon: IconName } | null>(null);
  const y = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const show = useCallback((text: string, icon: IconName = 'check') => {
    setMsg({ text, icon });
    Animated.spring(y, { toValue: 1, useNativeDriver: true }).start();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => Animated.timing(y, { toValue: 0, duration: 200, useNativeDriver: true }).start(() => setMsg(null)), 2800);
  }, [y]);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg ? (
        <Animated.View
          accessibilityLiveRegion="polite"
          style={[s.toast, shadow.sheet, { top: insets.top + 12, opacity: y, transform: [{ translateY: y.interpolate({ inputRange: [0, 1], outputRange: [-20, 0] }) }] }]}
        >
          <Icon name={msg.icon} size={20} color={colors.white} />
          <Txt v="small" color={colors.white} style={{ flex: 1 }}>{msg.text}</Txt>
        </Animated.View>
      ) : null}
    </ToastCtx.Provider>
  );
}

/* ---------- bottom sheet ---------- */

export function Sheet({ visible, onClose, title, children }: { visible: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable accessibilityLabel="Close" style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} onPress={onClose} />
        <View style={[s.sheet, shadow.sheet, { paddingBottom: insets.bottom + 24 }]} accessibilityViewIsModal>
          <View style={s.grab} />
          <Txt v="head">{title}</Txt>
          {children}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  empty: { alignItems: 'center', gap: 8, paddingVertical: 40, paddingHorizontal: 24 },
  emptyIco: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.pale, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  toast: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', gap: 12, alignItems: 'center', padding: 16, borderRadius: radius.md, backgroundColor: colors.forest, zIndex: 100 },
  sheet: { backgroundColor: colors.white, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 24, paddingTop: 12, gap: 16 },
  grab: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.lineStrong, marginBottom: 4 },
});
