import {
  AVATAR_MOODS,
  avatarColorSlots,
  CAT_EARS,
  CAT_SHAPES,
  type CatShape,
  COAT_PATTERNS,
  type CoatPattern,
  coatOf,
  DOG_EARS,
  DOG_SHAPES,
  defaultAvatar,
  type Avatar,
  type AvatarKind,
  type AvatarMood,
  type DogShape,
  EXTRAS,
  type Extra,
  FACIAL_HAIR,
  type FacialHair,
  GLASSES,
  type Glasses,
  HAIR_GROUPS,
  type HairStyle,
  HATS,
  type Hat,
  PET_HEADWEAR,
  PET_NECKWEAR,
  PET_TAILS,
  type PetEars,
  petFeatures,
  type PetHeadwear,
  type PetNeckwear,
  type PetTail,
  PICKABLE_TOP_PATTERNS,
  TOP_STYLES,
  type TopPattern,
  type TopStyle,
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
const HAIR_LABEL: Record<HairStyle, string> = {
  short: 'Short',
  long: 'Bob',
  straight: 'Long',
  ponytail: 'Ponytail',
  bun: 'Bun',
  wavy: 'Wavy',
  curly: 'Curly',
  coils: 'Short coils',
  afro: 'Afro',
  puffs: 'Afro puffs',
  braids: 'Braids',
  locs: 'Locs',
  buzz: 'Buzz cut',
  none: 'Bald',
};
const TOP_LABEL: Record<TopStyle, string> = {
  tee: 'T-shirt',
  hoodie: 'Hoodie',
  shirt: 'Collared shirt',
  sweater: 'V-neck jumper',
  jacket: 'Open jacket',
  overalls: 'Dungarees',
  dress: 'Dress',
};
const GLASSES_LABEL: Record<Glasses, string> = { none: 'None', round: 'Round', square: 'Square', sun: 'Sunglasses' };
const HAT_LABEL: Record<Hat, string> = { none: 'None', beanie: 'Beanie', cap: 'Cap', sunhat: 'Sun hat', headscarf: 'Headscarf', headband: 'Headband' };
const FACIAL_HAIR_LABEL: Record<FacialHair, string> = { none: 'None', moustache: 'Moustache', beard: 'Beard' };
const EXTRA_LABEL: Record<Extra, string> = { earrings: 'Earrings', headphones: 'Headphones', scarf: 'Scarf', freckles: 'Freckles' };
const DOG_LABEL: Record<DogShape, string> = {
  classic: 'Classic',
  doberman: 'Doberman',
  long: 'Long & low',
  fluffy: 'Fluffy',
  curly: 'Curly',
  stocky: 'Stocky',
};
const CAT_LABEL: Record<CatShape, string> = { classic: 'Shorthair', fluffy: 'Fluffy', slim: 'Slim', round: 'Round' };
const EARS_LABEL: Record<PetEars, string> = { floppy: 'Floppy', pointy: 'Pointy', tipped: 'Tipped', folded: 'Folded', tufted: 'Tufted' };
const TAIL_LABEL: Record<PetTail, string> = { long: 'Long', curled: 'Curled', short: 'Short', fluffy: 'Fluffy' };
const COAT_LABEL: Record<CoatPattern, string> = {
  plain: 'Plain',
  patches: 'Patches',
  spots: 'Spots',
  stripes: 'Stripes',
  tuxedo: 'Tuxedo',
  socks: 'Socks',
  points: 'Points',
  saddle: 'Saddle',
  tricolour: 'Tricolour',
};
const NECKWEAR_LABEL: Record<PetNeckwear, string> = { none: 'None', collar: 'Collar', tag: 'Collar & tag', bell: 'Bell collar', bandana: 'Bandana', bowtie: 'Bow tie' };
const HEADWEAR_LABEL: Record<PetHeadwear, string> = { none: 'None', bow: 'Bow', flower: 'Flower', beanie: 'Beanie' };
/** What pets saved before the second colour existed have in that slot. Picking Tricolour swaps it for white. */
const UNUSED_PET_BOTTOM = '#2E3A59';
const PATTERN_LABEL: Record<TopPattern, string> = {
  plain: 'Plain',
  stripes: 'Stripes',
  waves: 'Waves',
  flowers: 'Flowers',
  confetti: 'Confetti',
  pocket: 'Pocket',
  dots: 'Polka dots',
  gingham: 'Gingham',
  stars: 'Stars',
  zigzag: 'Zigzag',
  colourblock: 'Colour block',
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
            <Chip key={k} label={KIND_LABEL[k]} selected={avatar.kind === k} onPress={() => setAvatar({ ...avatar, kind: k, ears: undefined })} />
          ))}
        </View>
        {isPet ? <PetOptions avatar={avatar} setAvatar={setAvatar} /> : null}
        {!isPet ? (
          <>
            <ThemedText type="smallBold">Hair</ThemedText>
            {HAIR_GROUPS.map((group) => (
              <View key={group.label} style={styles.group}>
                <ThemedText type="small" themeColor="textSecondary">
                  {group.label}
                </ThemedText>
                <View style={styles.row}>
                  {group.styles.map((h) => (
                    <Chip
                      key={h}
                      label={HAIR_LABEL[h]}
                      selected={avatar.hairStyle === h}
                      onPress={() => setAvatar({ ...avatar, hairStyle: h })}
                    />
                  ))}
                </View>
              </View>
            ))}
            <ThemedText type="smallBold">Top</ThemedText>
            <View style={styles.row}>
              {TOP_STYLES.map((t) => (
                <Chip key={t} label={TOP_LABEL[t]} selected={(avatar.top ?? 'tee') === t} onPress={() => setAvatar({ ...avatar, top: t })} />
              ))}
            </View>
            <ThemedText type="smallBold">Pattern</ThemedText>
            <View style={styles.row}>
              {PICKABLE_TOP_PATTERNS.map((p) => (
                <Chip
                  key={p}
                  label={PATTERN_LABEL[p]}
                  // A top saved with the old pocket pattern draws as plain, so that's what shows as picked.
                  selected={(avatar.pattern === 'pocket' ? 'plain' : (avatar.pattern ?? 'plain')) === p}
                  onPress={() => setAvatar({ ...avatar, pattern: p })}
                />
              ))}
            </View>
            <ThemedText type="smallBold">Glasses</ThemedText>
            <View style={styles.row}>
              {GLASSES.map((g) => (
                <Chip key={g} label={GLASSES_LABEL[g]} selected={glassesOf(avatar) === g} onPress={() => setAvatar({ ...avatar, glasses: g })} />
              ))}
            </View>
            <ThemedText type="smallBold">Hat</ThemedText>
            <View style={styles.row}>
              {HATS.map((h) => (
                <Chip key={h} label={HAT_LABEL[h]} selected={(avatar.hat ?? 'none') === h} onPress={() => setAvatar({ ...avatar, hat: h })} />
              ))}
            </View>
            <ThemedText type="smallBold">Facial hair</ThemedText>
            <View style={styles.row}>
              {FACIAL_HAIR.map((f) => (
                <Chip
                  key={f}
                  label={FACIAL_HAIR_LABEL[f]}
                  selected={(avatar.facialHair ?? 'none') === f}
                  onPress={() => setAvatar({ ...avatar, facialHair: f })}
                />
              ))}
            </View>
            <ThemedText type="smallBold">Extras</ThemedText>
            <View style={styles.row}>
              {EXTRAS.map((x) => {
                const on = avatar.extras?.includes(x) ?? false;
                return (
                  <Chip
                    key={x}
                    label={EXTRA_LABEL[x]}
                    selected={on}
                    onPress={() => setAvatar({ ...avatar, extras: on ? (avatar.extras ?? []).filter((e) => e !== x) : [...(avatar.extras ?? []), x] })}
                  />
                );
              })}
            </View>
          </>
        ) : null}
      </Card>

      <Card>
        {avatarColorSlots(avatar.kind, avatar).map(({ slot, label, palette }) => (
          <View key={slot} style={styles.slot}>
            <ThemedText type="smallBold">{label}</ThemedText>
            <View style={styles.row}>
              {palette.map((color) => (
                <Swatch
                  key={color}
                  color={color}
                  label={`${label} ${color}`}
                  selected={(avatar.colors[slot] ?? '').toLowerCase() === color.toLowerCase()}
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

/** Shape, ears, tail, coat and accessories for a cat or dog. Changing the shape goes back to that shape's own ears and tail. */
function PetOptions({ avatar, setAvatar }: { avatar: Avatar; setAvatar: (a: Avatar) => void }) {
  const { ears, tail } = petFeatures(avatar);
  const coat = coatOf(avatar);
  const pickCoat = (c: CoatPattern) =>
    setAvatar({
      ...avatar,
      coat: c,
      colors: c === 'tricolour' && avatar.colors.bottom.toUpperCase() === UNUSED_PET_BOTTOM ? { ...avatar.colors, bottom: '#FFFFFF' } : avatar.colors,
    });
  return (
    <>
      <ThemedText type="smallBold">{avatar.kind === 'dog' ? 'Dog shape' : 'Cat shape'}</ThemedText>
      <View style={styles.row}>
        {avatar.kind === 'dog'
          ? DOG_SHAPES.map((s) => (
              <Chip key={s} label={DOG_LABEL[s]} selected={avatar.dogShape === s} onPress={() => setAvatar({ ...avatar, dogShape: s, ears: undefined, tail: undefined })} />
            ))
          : CAT_SHAPES.map((s) => (
              <Chip
                key={s}
                label={CAT_LABEL[s]}
                selected={(avatar.catShape ?? 'classic') === s}
                onPress={() => setAvatar({ ...avatar, catShape: s, ears: undefined, tail: undefined })}
              />
            ))}
      </View>
      <ThemedText type="smallBold">Ears</ThemedText>
      <View style={styles.row}>
        {(avatar.kind === 'dog' ? DOG_EARS : CAT_EARS).map((e) => (
          <Chip key={e} label={EARS_LABEL[e]} selected={ears === e} onPress={() => setAvatar({ ...avatar, ears: e })} />
        ))}
      </View>
      <ThemedText type="smallBold">Tail</ThemedText>
      <View style={styles.row}>
        {PET_TAILS.map((t) => (
          <Chip key={t} label={TAIL_LABEL[t]} selected={tail === t} onPress={() => setAvatar({ ...avatar, tail: t })} />
        ))}
      </View>
      <ThemedText type="smallBold">Coat</ThemedText>
      <View style={styles.row}>
        {COAT_PATTERNS.map((c) => (
          <Chip key={c} label={COAT_LABEL[c]} selected={coat === c} onPress={() => pickCoat(c)} />
        ))}
      </View>
      <ThemedText type="smallBold">Neck</ThemedText>
      <View style={styles.row}>
        {PET_NECKWEAR.map((n) => (
          <Chip key={n} label={NECKWEAR_LABEL[n]} selected={(avatar.neckwear ?? 'collar') === n} onPress={() => setAvatar({ ...avatar, neckwear: n })} />
        ))}
      </View>
      <ThemedText type="smallBold">Head</ThemedText>
      <View style={styles.row}>
        {PET_HEADWEAR.map((h) => (
          <Chip key={h} label={HEADWEAR_LABEL[h]} selected={(avatar.headwear ?? 'none') === h} onPress={() => setAvatar({ ...avatar, headwear: h })} />
        ))}
      </View>
    </>
  );
}

/** Avatars saved before there was a choice of frames store glasses as true (round) or false. */
function glassesOf(a: Avatar): Glasses {
  if (a.glasses === true) return 'round';
  return a.glasses || 'none';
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
  group: { gap: Spacing.one },
  swatchRing: { padding: 3, borderRadius: 999, borderWidth: 2 },
  swatch: { width: 32, height: 32, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
});
