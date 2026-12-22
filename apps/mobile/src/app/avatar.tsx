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
import { Image } from 'expo-image';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AvatarView, personKind } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ErrorText, Loading, Screen } from '@/components/ui';
import { DRESSING_SCENES } from '@/constants/room-scenes';
import { Spacing } from '@/constants/theme';
import { useScheme, useTheme } from '@/hooks/use-theme';
import { useAppearance } from '@/lib/appearance';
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
  const tabs = isPet ? petTabs(avatar, setAvatar, kinds) : personTabs(avatar, setAvatar, kinds);
  const [tabKey, setTabKey] = useState(tabs[0]!.key);
  // Switching between a person's and a pet's tabs can't happen, but a missing tab falls back to the first.
  const tab = tabs.find((t) => t.key === tabKey) ?? tabs[0]!;
  const colorSlots = avatarColorSlots(avatar.kind, avatar);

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
      <DressingRoom avatar={avatar} title={title} mood={mood} setMood={setMood} />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {tabs.map((t) => (
          <Chip key={t.key} label={t.label} selected={t.key === tab.key} onPress={() => setTabKey(t.key)} />
        ))}
      </ScrollView>

      <ScrollView
        key={tab.key}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.strip}
        accessibilityRole={tab.multi ? undefined : 'radiogroup'}
        accessibilityLabel={tab.label}>
        {tab.options.map((o) => (
          <OptionTile key={o.id} option={o} multi={tab.multi} crop={tab.crop} title={title} />
        ))}
      </ScrollView>

      {colorSlots
        .filter(({ slot }) => tab.colors.includes(slot))
        .map(({ slot, label, palette }) => (
          <View key={slot} style={styles.colorRow}>
            <ThemedText type="smallBold" style={styles.colorLabel}>
              {label}
            </ThemedText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.swatches}>
              {palette.map((color) => (
                <Swatch
                  key={color}
                  color={color}
                  label={`${label} ${color}`}
                  selected={(avatar.colors[slot] ?? '').toLowerCase() === color.toLowerCase()}
                  onPress={() => setAvatar({ ...avatar, colors: { ...avatar.colors, [slot]: color } })}
                />
              ))}
            </ScrollView>
          </View>
        ))}

      <ErrorText error={error} />
      <Button title="Save" onPress={onSave} busy={busy} />
    </Screen>
  );
}

/** One pick in a tab's strip: a little picture of the avatar wearing it. */
type Option = { id: string; label: string; selected: boolean; preview: Avatar; onPress: () => void };
type Tab = {
  key: string;
  label: string;
  options: Option[];
  /** The part of the avatar the pictures crop in on. */
  crop: string;
  /** The colours that go with the tab, shown under its pictures. */
  colors: (keyof Avatar['colors'])[];
  /** Several can be on at once (extras), rather than one of them. */
  multi?: boolean;
};

/** Crops of the 120 × 120 avatar drawing, for the pictures in the strip. A kid stands lower and smaller, so their head sits further down. */
const CROPS = {
  whole: '0 0 120 120',
  /** Pets stand low and wide, so this leaves out the empty top of the drawing. */
  pet: '6 28 108 92',
  person: '18 4 84 116',
  head: { adult: '33 2 54 54', kid: '35 22 50 50' },
  top: { adult: '30 40 60 54', kid: '32 52 56 50' },
  outfit: { adult: '20 40 80 80', kid: '30 58 60 60' },
} as const;

function option<K extends string>(
  avatar: Avatar,
  setAvatar: (a: Avatar) => void,
  id: K,
  label: string,
  selected: boolean,
  change: Partial<Avatar>,
): Option {
  const preview = { ...avatar, ...change };
  return { id, label, selected, preview, onPress: () => setAvatar(preview) };
}

/** A person's tabs: shape and skin, hair, top, pattern, glasses, hat, facial hair and extras. */
function personTabs(avatar: Avatar, setAvatar: (a: Avatar) => void, kinds: AvatarKind[]): Tab[] {
  const o = (id: string, label: string, selected: boolean, change: Partial<Avatar>) => option(avatar, setAvatar, id, label, selected, change);
  const size = avatar.kind === 'kid' ? 'kid' : 'adult';
  const head = CROPS.head[size];
  const top = CROPS.top[size];
  const pattern = avatar.pattern === 'pocket' ? 'plain' : (avatar.pattern ?? 'plain');
  return [
    { key: 'shape', label: 'Shape', crop: CROPS.person, colors: ['base'], options: kinds.map((k) => o(k, KIND_LABEL[k], avatar.kind === k, { kind: k, ears: undefined })) },
    {
      key: 'hair',
      label: 'Hair',
      crop: head,
      colors: ['hair'],
      options: HAIR_GROUPS.flatMap((g) => g.styles).map((h) => o(h, HAIR_LABEL[h], avatar.hairStyle === h, { hairStyle: h })),
    },
    { key: 'top', label: 'Top', crop: CROPS.outfit[size], colors: ['top', 'bottom'], options: TOP_STYLES.map((t) => o(t, TOP_LABEL[t], (avatar.top ?? 'tee') === t, { top: t })) },
    {
      key: 'pattern',
      label: 'Pattern',
      crop: top,
      colors: ['top', 'accent'],
      // A top saved with the old pocket pattern draws as plain, so that's what shows as picked.
      options: PICKABLE_TOP_PATTERNS.map((p) => o(p, PATTERN_LABEL[p], pattern === p, { pattern: p })),
    },
    { key: 'glasses', label: 'Glasses', crop: head, colors: [], options: GLASSES.map((g) => o(g, GLASSES_LABEL[g], glassesOf(avatar) === g, { glasses: g })) },
    { key: 'hat', label: 'Hat', crop: head, colors: ['accent'], options: HATS.map((h) => o(h, HAT_LABEL[h], (avatar.hat ?? 'none') === h, { hat: h })) },
    {
      key: 'face',
      label: 'Facial hair',
      crop: head,
      colors: ['hair'],
      options: FACIAL_HAIR.map((f) => o(f, FACIAL_HAIR_LABEL[f], (avatar.facialHair ?? 'none') === f, { facialHair: f })),
    },
    {
      key: 'extras',
      label: 'Extras',
      crop: CROPS.person,
      colors: ['accent'],
      multi: true,
      options: EXTRAS.map((x) => {
        const extras = avatar.extras ?? [];
        const on = extras.includes(x);
        // The picture always shows it on; a tap turns it on or off.
        return { id: x, label: EXTRA_LABEL[x], selected: on, preview: { ...avatar, extras: on ? extras : [...extras, x] }, onPress: () => setAvatar({ ...avatar, extras: on ? extras.filter((e) => e !== x) : [...extras, x] }) };
      }),
    },
  ];
}

/** A cat's or dog's tabs. Changing the shape goes back to that shape's own ears and tail. */
function petTabs(avatar: Avatar, setAvatar: (a: Avatar) => void, kinds: AvatarKind[]): Tab[] {
  const o = (id: string, label: string, selected: boolean, change: Partial<Avatar>) => option(avatar, setAvatar, id, label, selected, change);
  const { ears, tail } = petFeatures(avatar);
  const coat = coatOf(avatar);
  const crop = CROPS.pet;
  const shapes =
    avatar.kind === 'dog'
      ? DOG_SHAPES.map((s) => o(s, DOG_LABEL[s], avatar.dogShape === s, { dogShape: s, ears: undefined, tail: undefined }))
      : CAT_SHAPES.map((s) => o(s, CAT_LABEL[s], (avatar.catShape ?? 'classic') === s, { catShape: s, ears: undefined, tail: undefined }));
  return [
    { key: 'animal', label: 'Animal', crop, colors: ['base'], options: kinds.map((k) => o(k, KIND_LABEL[k], avatar.kind === k, { kind: k, ears: undefined })) },
    { key: 'shape', label: 'Shape', crop, colors: ['base'], options: shapes },
    { key: 'ears', label: 'Ears', crop, colors: [], options: (avatar.kind === 'dog' ? DOG_EARS : CAT_EARS).map((e) => o(e, EARS_LABEL[e], ears === e, { ears: e })) },
    { key: 'tail', label: 'Tail', crop, colors: [], options: PET_TAILS.map((t) => o(t, TAIL_LABEL[t], tail === t, { tail: t })) },
    {
      key: 'coat',
      label: 'Coat',
      crop,
      colors: ['base', 'hair', 'bottom'],
      options: COAT_PATTERNS.map((c) => {
        // Picking Tricolour swaps the unused second colour of an older pet for white.
        const colors = c === 'tricolour' && avatar.colors.bottom.toUpperCase() === UNUSED_PET_BOTTOM ? { ...avatar.colors, bottom: '#FFFFFF' } : avatar.colors;
        return o(c, COAT_LABEL[c], coat === c, { coat: c, colors });
      }),
    },
    { key: 'neck', label: 'Neck', crop, colors: ['top'], options: PET_NECKWEAR.map((n) => o(n, NECKWEAR_LABEL[n], (avatar.neckwear ?? 'collar') === n, { neckwear: n })) },
    { key: 'head', label: 'Head', crop, colors: ['top'], options: PET_HEADWEAR.map((h) => o(h, HEADWEAR_LABEL[h], (avatar.headwear ?? 'none') === h, { headwear: h })) },
  ];
}

/** Height of the dressing room. The painting is 600 × 200 with its floor 16 up from the bottom. */
const ROOM_HEIGHT = 210;

/**
 * The avatar standing in the dressing room, painted in the person's theme and mode like the rooms, with faces in the
 * side to try out each mood. Moods aren't saved: the app picks one to fit each place.
 */
function DressingRoom({ avatar, title, mood, setMood }: { avatar: Avatar; title: string; mood: AvatarMood; setMood: (m: AvatarMood) => void }) {
  const { theme: themeName } = useAppearance();
  const scheme = useScheme();
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  // The painting covers the frame from the floor up, so it's scaled by whichever side it has to fill.
  const scale = Math.max(ROOM_HEIGHT / 200, width / 600);
  const floor = ROOM_HEIGHT - 16 * scale;
  const size = Math.round(ROOM_HEIGHT * 0.8);
  const head = CROPS.head[avatar.kind === 'kid' ? 'kid' : 'adult'];
  const isPet = avatar.kind === 'dog' || avatar.kind === 'cat';
  return (
    <View style={[styles.room, { borderColor: theme.border }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <Image
        source={DRESSING_SCENES[themeName][scheme]}
        contentFit="cover"
        contentPosition="bottom"
        transition={0}
        cachePolicy="memory-disk"
        style={StyleSheet.absoluteFill}
        accessible={false}
      />
      {/* The avatar's feet are at 116 of its 120: stood on the floor, a touch in front of it. */}
      <View style={[styles.figure, { top: floor - (size * 116) / 120 + 4 * scale, marginLeft: -size / 2 }]}>
        <AvatarView avatar={avatar} fallbackKind={avatar.kind} seed={title} size={size} mood={mood} label={`${title}'s avatar`} />
      </View>
      <View style={[styles.moods, { backgroundColor: theme.background + 'CC' }]} accessibilityRole="radiogroup" accessibilityLabel="Try a mood">
        {AVATAR_MOODS.map((m) => (
          <Pressable
            key={m}
            accessibilityRole="radio"
            accessibilityLabel={MOOD_LABEL[m]}
            accessibilityState={{ selected: mood === m }}
            onPress={() => setMood(m)}
            hitSlop={2}
            style={[styles.mood, { backgroundColor: mood === m ? theme.tint : scheme === 'dark' ? TILE_AFTER_DARK : theme.backgroundElement }]}>
            <AvatarView avatar={avatar} fallbackKind={avatar.kind} seed={title} size={26} mood={m} viewBox={isPet ? CROPS.whole : head} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Behind the pictures after dark: a pale card, so dark hair and black coats still show. */
const TILE_AFTER_DARK = '#E9E0D2';

function OptionTile({ option, multi, crop, title }: { option: Option; multi?: boolean; crop: string; title: string }) {
  const theme = useTheme();
  const scheme = useScheme();
  return (
    <Pressable
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityLabel={option.label}
      accessibilityState={multi ? { checked: option.selected } : { selected: option.selected }}
      onPress={option.onPress}
      style={styles.tile}>
      <View
        style={[
          styles.tilePicture,
          { backgroundColor: scheme === 'dark' ? TILE_AFTER_DARK : theme.backgroundElement, borderColor: option.selected ? theme.tint : theme.border, borderWidth: option.selected ? 3 : 1 },
        ]}>
        <AvatarView avatar={option.preview} fallbackKind={option.preview.kind} seed={title} size={68} viewBox={crop} />
      </View>
      <ThemedText type={option.selected ? 'smallBold' : 'small'} themeColor={option.selected ? 'text' : 'textSecondary'} numberOfLines={1} style={styles.tileLabel}>
        {option.label}
      </ThemedText>
    </Pressable>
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
  room: { height: ROOM_HEIGHT, borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
  figure: { position: 'absolute', left: '50%' },
  moods: { position: 'absolute', right: Spacing.two, top: Spacing.two, gap: Spacing.half, borderRadius: 999, padding: 3 },
  mood: { width: 30, height: 30, borderRadius: 999, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  row: { gap: Spacing.two },
  strip: { gap: Spacing.two + 2 },
  tile: { width: 84, alignItems: 'center', gap: Spacing.one },
  tilePicture: { width: 84, height: 84, borderRadius: 18, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  tileLabel: { textAlign: 'center' },
  colorRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  colorLabel: { width: 84 },
  swatches: { gap: Spacing.one + 2, alignItems: 'center' },
  swatchRing: { padding: 3, borderRadius: 999, borderWidth: 2 },
  swatch: { width: 28, height: 28, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
});
