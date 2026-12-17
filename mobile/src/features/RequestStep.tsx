import type { ReactNode } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { colors } from '@/theme/tokens';
import { useDraft } from './requestDraft';
import { Button, Progress, Screen, TopBar, Txt } from '@/ui';

export const STEPS = ['where', 'when', 'who', 'place', 'budget', 'review'] as const;

/** Shared frame for the six request steps: step bar, title, one main action. */
export function RequestStep({
  step, title, sub, children, next, nextLabel = 'Next', canNext = true, summary, busy,
}: {
  step: number; title: string; sub?: string; children: ReactNode; next: () => void; nextLabel?: string; canNext?: boolean; summary?: string; busy?: boolean;
}) {
  const { reset } = useDraft();
  return (
    <Screen
      top={
        <>
          <TopBar
            title={`Step ${step} of ${STEPS.length}`}
            right={<Button label="Close" kind="ghost" small onPress={() => { reset(); router.dismissTo('/home'); }} />}
          />
          <Progress step={step} total={STEPS.length} />
        </>
      }
      footer={
        <View style={{ gap: 8 }}>
          {summary ? <Txt v="caption" center>{summary}</Txt> : null}
          <Button label={nextLabel} block disabled={!canNext} loading={busy} onPress={next} icon={step === STEPS.length ? 'send' : undefined} />
        </View>
      }
    >
      <Txt v="title" accessibilityRole="header" style={{ marginTop: 16 }}>{title}</Txt>
      {sub ? <Txt v="small" color={colors.muted} style={{ marginTop: 8 }}>{sub}</Txt> : null}
      <View style={{ marginTop: 20, gap: 12 }}>{children}</View>
    </Screen>
  );
}
