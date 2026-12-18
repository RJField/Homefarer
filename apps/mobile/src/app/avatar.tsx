import {
  AVATAR_MOODS,
  avatarColorSlots,
  defaultAvatar,
  type Avatar,
  type AvatarKind,
  type AvatarMood,
  type DogShape,
  type HairStyle,
  TOP_PATTERNS,
  type TopPattern,
} from '@homefarer/shared';
import { useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AvatarView, personKind } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { settingsKeeper } from '@/lib/onboarding';
import { keys, useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

const KIND_LABEL: Record<AvatarKind, string> = { adult: 'Grown-up', kid: 'Kid', dog: 'Dog', cat: 'Cat' };
const HAIR_LABEL: Record<HairStyle, string> = { short: 'Short', long: 'Long', bun: 'Bun', none: 'None' };
const DOG_LABEL: Record<DogShape, string> = { classic: 'Classic', doberman: 'Doberman' };
const PATTERN_LABEL: Record<TopPattern, string> = {
  plain: 'Plain',
  stripes: 'Stripes',
  waves: 'Waves',
  flowers: 'Flowers',
  confetti: 'Confetti',
  pocket: 'Pocket',
};
const MOOD_LABEL: Record<AvatarMood, string> = {
  happy: 'Happy',
  joy: 'Joy',
  wink: 'Wink',
  wow: 'Wow',
  sleepy: 'Sleepy',
};

export default function AvatarScreen() {
  return (
    <RequireSession>
      <AvatarEditorLoader />
    </RequireSession>
  );
}

/** Finds whose avatar this is: yours, or a pet's with `?pet=<id>`. */
function AvatarEditorLoader() {
  const { pet: petId } = useLocalSearchParams<{ pet?: string }>();
  const me = useMe();
  if (me.isPending) return <Loading />;
  if (!me.data) return <Screen><ErrorText error={me.error ?? 'Could not load your household'} /></Screen>;

  const household = me.data.households[0];
  if (petId) {
    const pet = household?.pets.find((p) => p.id === petId);
    if (!pet || !household) return <Screen><ErrorText error="That pet isn't in your household" /></Screen>;
    if (household.role !== 'owner') {
      return <Screen><ErrorText error={`${settingsKeeper(household)} can change how your pets look`} /></Screen>;
    }
    return (
      <AvatarEditor
        key={pet.id}
        title={pet.name}
        initial={pet.avatar ?? defaultAvatar('dog', pet.id)}
        kinds={['dog', 'cat']}
        save={(a) => api.setPetAvatar(pet.id, a)}
      />
    );
  }

  const role = household?.members.find((m) => m.userId === me.data.user.id)?.role ?? 'adult';
  return (
    <AvatarEditor
      key="me"
      title={me.data.user.name}
      initial={me.data.user.avatar ?? defaultAvatar(personKind(role), me.data.user.id)}
      kinds={['adult', 'kid']}
      save={api.setMyAvatar}
    />
  );
}

function AvatarEditor({
  title,
  initial,
  kinds,
  save,
}: {
  title: string;
  initial: Avatar;
  kinds: AvatarKind[];
  save: (a: Avatar) => Promise<unknown>;
}) {
  const qc = useQueryClient();
  const [avatar, setAvatar] = useState<Avatar>(initial);
  const [mood, setMood] = useState<AvatarMood>('happy');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const isPet = avatar.kind === 'dog' || avatar.kind === 'cat';

  async function onSave() {
    setBusy(true);
    setError(null);
    try {
      await save(avatar);
      await qc.invalidateQueries({ queryKey: keys.me });
      if (router.canGoBack()) router.back();
      else router.replace('/household');
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: isPet ? `How ${title} looks` : 'Your avatar' }} />
      <View style={styles.stage}>
        <AvatarView avatar={avatar} fallbackKind={avatar.kind} seed={title} size={180} mood={mood} label={`${title}'s avatar`} />
      </View>
      <View style={[styles.row, styles.center]}>
        {AVATAR_MOODS.map((m) => (
          <Chip key={m} label={MOOD_LABEL[m]} selected={mood === m} onPress={() => setMood(m)} />
        ))}
      </View>
      <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
        Moods are just to try it out. The app picks one to fit each place.
      </ThemedText>

      <Card>
        <ThemedText type="smallBold">{isPet ? 'Animal' : 'Shape'}</ThemedText>
        <View style={styles.row}>
          {kinds.map((k) => (
            <Chip key={k} label={KIND_LABEL[k]} selected={avatar.kind === k} onPress={() => setAvatar({ ...avatar, kind: k })} />
          ))}
        </View>
        {avatar.kind === 'dog' ? (
          <>
            <ThemedText type="smallBold">Dog shape</ThemedText>
            <View style={styles.row}>
              {(['classic', 'doberman'] as const).map((s) => (
                <Chip
                  key={s}
                  label={DOG_LABEL[s]}
                  selected={avatar.dogShape === s}
                  onPress={() => setAvatar({ ...avatar, dogShape: s })}
                />
              ))}
            </View>
          </>
        ) : null}
        {!isPet ? (
          <>
            <ThemedText type="smallBold">Hair</ThemedText>
            <View style={styles.row}>
              {(['short', 'long', 'bun', 'none'] as const).map((h) => (
                <Chip
                  key={h}
                  label={HAIR_LABEL[h]}
                  selected={avatar.hairStyle === h}
                  onPress={() => setAvatar({ ...avatar, hairStyle: h })}
                />
              ))}
            </View>
            <ThemedText type="smallBold">Top</ThemedText>
            <View style={styles.row}>
              {TOP_PATTERNS.map((p) => (
                <Chip
                  key={p}
                  label={PATTERN_LABEL[p]}
                  selected={(avatar.pattern ?? 'plain') === p}
                  onPress={() => setAvatar({ ...avatar, pattern: p })}
                />
              ))}
            </View>
            <ThemedText type="smallBold">Glasses</ThemedText>
            <View style={styles.row}>
              <Chip label="None" selected={!avatar.glasses} onPress={() => setAvatar({ ...avatar, glasses: false })} />
              <Chip label="Round" selected={!!avatar.glasses} onPress={() => setAvatar({ ...avatar, glasses: true })} />
            </View>
          </>
        ) : null}
      </Card>

      <Card>
        {avatarColorSlots(avatar.kind).map(({ slot, label, palette }) => (
          <View key={slot} style={styles.slot}>
            <ThemedText type="smallBold">{label}</ThemedText>
            <View style={styles.row}>
              {palette.map((color) => (
                <Swatch
                  key={color}
                  color={color}
                  label={`${label} ${color}`}
                  selected={avatar.colors[slot].toLowerCase() === color.toLowerCase()}
                  onPress={() => setAvatar({ ...avatar, colors: { ...avatar.colors, [slot]: color } })}
                />
              ))}
            </View>
          </View>
        ))}
      </Card>

      <ErrorText error={error} />
      <Button title="Save" onPress={onSave} busy={busy} />
    </Screen>
  );
}

function Swatch({
  color,
  label,
  selected,
  onPress,
}: {
  color: string;
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={4}
      style={[styles.swatchRing, { borderColor: selected ? theme.text : 'transparent' }]}>
      <View style={[styles.swatch, { backgroundColor: color, borderColor: theme.border }]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stage: { alignItems: 'center', paddingTop: Spacing.two },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  center: { justifyContent: 'center' },
  centerText: { textAlign: 'center' },
  slot: { gap: Spacing.two, paddingBottom: Spacing.two },
  swatchRing: { padding: 3, borderRadius: 999, borderWidth: 2 },
  swatch: { width: 32, height: 32, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
});
