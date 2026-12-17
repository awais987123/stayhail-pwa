import { View } from 'react-native';
import type { Property } from '@/api/types';
import { monthYear, plural, where } from '@/lib/format';
import { colors } from '@/theme/tokens';
import { Avatar, Divider, Icon, Notice, Row, Tag, Txt, Verification, amenityIcon } from '@/ui';

/** Name, facts, amenities and host block shared by the offer and property screens. */
export function PropertyBody({ p, facts }: { p: Property; facts?: { icon: 'calendar' | 'check' | 'guests' | 'bed'; text: string }[] }) {
  const base = [
    p.sleeps ? { icon: 'guests' as const, text: `Sleeps ${p.sleeps}` } : null,
    p.bedrooms ? { icon: 'bed' as const, text: plural(p.bedrooms, 'bedroom') } : null,
  ].filter(Boolean) as { icon: 'guests' | 'bed'; text: string }[];
  const all = [...base, ...(facts ?? [])];
  return (
    <View style={{ gap: 16 }}>
      <View>
        <Txt v="title" accessibilityRole="header">{p.name}</Txt>
        <Txt color={colors.muted} style={{ marginTop: 4 }}>{where(p)}</Txt>
        <Row gap={8} style={{ marginTop: 12, flexWrap: 'wrap' }}>
          {p.host.verificationStatus === 'verified' ? <Tag label="Host ID verified" icon="shield" /> : null}
          {p.familiesOnly ? <Tag label="Families only" /> : null}
        </Row>
      </View>
      {all.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 }}>
          {all.map((f) => (
            <Row key={f.text} gap={10} align="flex-start" style={{ width: '50%', paddingRight: 8 }}>
              <Icon name={f.icon} size={20} color={colors.sage} />
              <Txt style={{ flex: 1 }}>{f.text}</Txt>
            </Row>
          ))}
        </View>
      ) : null}
      <Divider />
      <Row gap={14} align="flex-start">
        <Avatar name={p.host.name} size={64} />
        <View style={{ flex: 1, gap: 2 }}>
          <Txt v="section">Hosted by {p.host.name}</Txt>
          <Verification status={p.host.verificationStatus} long />
          <Txt v="small" color={colors.muted}>
            Joined {monthYear(p.host.joinedAt)}{p.host.languages?.length ? ` · speaks ${p.host.languages.join(', ').replace(/, ([^,]*)$/, ' and $1')}` : ''}
          </Txt>
        </View>
      </Row>
      {p.description ? <Txt style={{ fontStyle: 'italic' }}>“{p.description}”</Txt> : null}
      {p.amenities.length ? (
        <View>
          <Txt v="section">What’s there</Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 12, marginTop: 12 }}>
            {p.amenities.map((a) => (
              <Row key={a} gap={10} style={{ width: '50%' }}><Icon name={amenityIcon(a)} size={20} color={colors.sage} /><Txt>{a}</Txt></Row>
            ))}
          </View>
        </View>
      ) : null}
      {p.houseRules ? (
        <View><Txt v="section">House rules</Txt><Txt style={{ marginTop: 6 }}>{p.houseRules}</Txt></View>
      ) : null}
      <Notice icon="lock">{`${p.host.name.split(' ')[0]}'s phone number and the exact address are shared only after the booking is confirmed.`}</Notice>
    </View>
  );
}
