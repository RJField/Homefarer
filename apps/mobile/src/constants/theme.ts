/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

/** The colours every theme defines, for light and dark mode alike. */
export type Palette = {
  text: string;
  textSecondary: string;
  /** The page behind everything. */
  background: string;
  /** Cards, fields and the tab bar: a step up from the page. */
  backgroundElement: string;
  backgroundSelected: string;
  border: string;
  /** Buttons, selected tabs and links. */
  tint: string;
  onTint: string;
  /** Tags and small labels that sit beside the tint. */
  secondary: string;
  /** Highlights such as "new" badges. Never used for text on the page. */
  accent: string;
  onAccent: string;
  danger: string;
};

export type ThemeName = 'heather' | 'field' | 'inkClay' | 'workshop' | 'lantern';

/**
 * The app's rooms. Home is the house itself; each pillar is a room with its own colour:
 * the kitchen for meals, the pantry for shopping and recipes, the utility room for chores and the living room for the household.
 */
export type Room = 'house' | 'kitchen' | 'pantry' | 'utility' | 'living';

/** The four rooms, without the house. */
export type RoomId = Exclude<Room, 'house'>;

/**
 * Each room's colour in one mode. It takes the place of the tint in that room, so it meets the same contrast, and no
 * room shares its colour with the house's tint, so stepping into a room always changes the light.
 */
export type RoomColors = Record<RoomId, string> & { onRoom: string };

export type Theme = {
  name: string;
  description: string;
  light: Palette;
  dark: Palette;
  rooms: { light: RoomColors; dark: RoomColors };
};

/**
 * The colour themes people can pick from in Household › Appearance. Every text colour here reaches 4.5:1 against
 * the backgrounds it sits on, in both modes.
 */
export const Themes: Record<ThemeName, Theme> = {
  heather: {
    name: 'Heather',
    description: 'Deep magenta heather, bracken and amber on oat, for cosy autumn evenings.',
    light: {
      text: '#2D201F',
      textSecondary: '#6A564F',
      background: '#F0E7DC',
      backgroundElement: '#FCF7F0',
      backgroundSelected: '#E6D9CB',
      border: '#DBCBBB',
      tint: '#8B1D52',
      onTint: '#FFFFFF',
      secondary: '#8A4A14',
      accent: '#D9962A',
      onAccent: '#2A1A0C',
      danger: '#B42318',
    },
    dark: {
      text: '#F3E9E2',
      textSecondary: '#B0A098',
      background: '#1C1615',
      backgroundElement: '#28201E',
      backgroundSelected: '#352A27',
      border: '#3F322E',
      tint: '#EC8DB5',
      onTint: '#1C1615',
      secondary: '#E3A456',
      accent: '#E0A040',
      onAccent: '#1F1406',
      danger: '#F2766B',
    },
    rooms: {
      light: { kitchen: '#9A4513', pantry: '#4F5E1F', utility: '#2E5B58', living: '#5A4180', onRoom: '#FFFFFF' },
      dark: { kitchen: '#F2A066', pantry: '#BFCB7A', utility: '#82C2BA', living: '#C2A8E8', onRoom: '#1A1412' },
    },
  },
  field: {
    name: 'Field',
    description: 'Burgundy wine, oak and gold on blush parchment, like mulled wine by the fire.',
    light: {
      text: '#2E1A1D',
      textSecondary: '#6E5257',
      background: '#F2E4E0',
      backgroundElement: '#FCF5F3',
      backgroundSelected: '#E8D3CF',
      border: '#DCC2BD',
      tint: '#6A1527',
      onTint: '#FFFFFF',
      secondary: '#7A4A1E',
      accent: '#D4A02A',
      onAccent: '#2A1A0C',
      danger: '#B42318',
    },
    dark: {
      text: '#F2E4E2',
      textSecondary: '#AE9A9B',
      background: '#140D0E',
      backgroundElement: '#1E1415',
      backgroundSelected: '#2A1C1E',
      border: '#352426',
      tint: '#D9808F',
      onTint: '#140D0E',
      secondary: '#D9A66A',
      accent: '#D99A38',
      onAccent: '#1A1006',
      danger: '#FF7A5C',
    },
    rooms: {
      light: { kitchen: '#9A3A24', pantry: '#4A5A24', utility: '#4E4670', living: '#834F12', onRoom: '#FFFFFF' },
      dark: { kitchen: '#E8907A', pantry: '#B5C27A', utility: '#ADA6D6', living: '#E2AE5C', onRoom: '#140D0E' },
    },
  },
  inkClay: {
    name: 'Ink & Clay',
    description: 'Navy ink on stone, with terracotta.',
    light: {
      text: '#1F2328',
      textSecondary: '#5A616B',
      background: '#EFEBE4',
      backgroundElement: '#FAF8F4',
      backgroundSelected: '#E2DCD1',
      border: '#D6CFC3',
      tint: '#2C4767',
      onTint: '#FFFFFF',
      secondary: '#984829',
      accent: '#C99F52',
      onAccent: '#2A1E10',
      danger: '#B42318',
    },
    dark: {
      text: '#ECE8E1',
      textSecondary: '#9AA1AA',
      background: '#16191D',
      backgroundElement: '#20242A',
      backgroundSelected: '#2B3038',
      border: '#323840',
      tint: '#8FB0D6',
      onTint: '#16191D',
      secondary: '#E38C64',
      accent: '#D9B676',
      onAccent: '#1F1608',
      danger: '#F2766B',
    },
    rooms: {
      light: { kitchen: '#A3393B', pantry: '#2D6170', utility: '#7D5A1E', living: '#6E4567', onRoom: '#FFFFFF' },
      dark: { kitchen: '#F08591', pantry: '#7FB5C2', utility: '#E6A85C', living: '#C99BC0', onRoom: '#16191D' },
    },
  },
  workshop: {
    name: 'Workshop',
    description: 'Rust, olive and charcoal.',
    light: {
      text: '#26221E',
      textSecondary: '#675E54',
      background: '#F4EFE6',
      backgroundElement: '#FFFDF8',
      backgroundSelected: '#E8E0D2',
      border: '#DDD3C3',
      tint: '#A3452A',
      onTint: '#FFFFFF',
      secondary: '#566131',
      accent: '#D69A2D',
      onAccent: '#2A1E10',
      danger: '#9F1D1D',
    },
    dark: {
      text: '#F1EBE1',
      textSecondary: '#A89E91',
      background: '#1B1815',
      backgroundElement: '#26221E',
      backgroundSelected: '#322D28',
      border: '#3A342D',
      tint: '#E07A52',
      onTint: '#1B1815',
      secondary: '#AEB878',
      accent: '#E3AE4A',
      onAccent: '#1F1608',
      danger: '#F58A8A',
    },
    rooms: {
      light: { kitchen: '#9E2F4A', pantry: '#2F6A55', utility: '#4D5F78', living: '#6B4664', onRoom: '#FFFFFF' },
      dark: { kitchen: '#EE86A8', pantry: '#7DC4A4', utility: '#A9B9CC', living: '#D2A6C6', onRoom: '#1B1815' },
    },
  },
  lantern: {
    name: 'Lantern',
    description: 'Warm lamplight on deep indigo.',
    light: {
      text: '#1E1838',
      textSecondary: '#5B5480',
      background: '#F1EEFB',
      backgroundElement: '#FFFFFF',
      backgroundSelected: '#E4DEFA',
      border: '#D6CFF2',
      tint: '#5A3BD6',
      onTint: '#FFFFFF',
      secondary: '#B3417A',
      accent: '#FF8A3D',
      onAccent: '#2A1505',
      danger: '#B42318',
    },
    dark: {
      text: '#F1EEFF',
      textSecondary: '#ABA5CC',
      background: '#120E24',
      backgroundElement: '#1C1736',
      backgroundSelected: '#2A2350',
      border: '#2F2856',
      tint: '#B9A6FF',
      onTint: '#1A1030',
      secondary: '#7FD8FF',
      accent: '#FF5FA2',
      onAccent: '#1A1030',
      danger: '#FF7A7A',
    },
    rooms: {
      light: { kitchen: '#A83C10', pantry: '#0B6E56', utility: '#7D5503', living: '#1F5FA8', onRoom: '#FFFFFF' },
      dark: { kitchen: '#FF8A3D', pantry: '#2FD3A6', utility: '#FFC24A', living: '#6CC6FF', onRoom: '#14102A' },
    },
  },
};

/** Blend two #rrggbb colours: 0 is all `a`, 1 is all `b`. */
export function mix(a: string, b: string, amount: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2]
    .map((i) => Math.round(channel(a, i) * (1 - amount) + channel(b, i) * amount).toString(16).padStart(2, '0'))
    .join('')}`;
}

/** How much of the room's colour washes the page for selected things: a soft light, stronger at night. */
const ROOM_WASH = { light: 0.1, dark: 0.16 } as const;

const palettes = new Map<string, Palette>();

/**
 * The palette inside a room. The room's colour takes the place of the tint, and a soft wash of it takes the place of
 * the selected background, so chips, the lit dock button and selected rows glow in the room's light. The house is the
 * theme's own palette. Every room colour reaches 4.5:1 against the page, cards and its wash, and the text does too.
 */
export function roomPalette(theme: ThemeName, scheme: 'light' | 'dark', room: Room): Palette {
  const base = Themes[theme][scheme];
  if (room === 'house') return base;
  const key = `${theme}/${scheme}/${room}`;
  let palette = palettes.get(key);
  if (!palette) {
    const rooms = Themes[theme].rooms[scheme];
    const tint = rooms[room];
    palette = { ...base, tint, onTint: rooms.onRoom, backgroundSelected: mix(base.background, tint, ROOM_WASH[scheme]) };
    palettes.set(key, palette);
  }
  return palette;
}

export const DefaultThemeName: ThemeName = 'heather';

export type ThemeColor = keyof Palette;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const MaxContentWidth = 640;
