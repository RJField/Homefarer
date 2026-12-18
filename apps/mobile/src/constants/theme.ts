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

export type ThemeName = 'field' | 'inkClay' | 'workshop' | 'lantern';

/**
 * The app's rooms. Home is the house itself; each pillar is a room with its own colour:
 * the kitchen for food, the pantry for shopping, the utility room for chores and the living room for the household.
 */
export type Room = 'house' | 'kitchen' | 'pantry' | 'utility' | 'living';

/** Each room's colour in one mode. It takes the place of the tint in that room, so it meets the same contrast. */
export type RoomColors = Record<Exclude<Room, 'house'>, string> & { onRoom: string };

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
  field: {
    name: 'Field',
    description: 'Moss, ochre and bark on khaki.',
    light: {
      text: '#2B2620',
      textSecondary: '#625B4F',
      background: '#EEEADD',
      backgroundElement: '#FBF9F2',
      backgroundSelected: '#E3DECD',
      border: '#D5CFBC',
      tint: '#3E5638',
      onTint: '#FFFFFF',
      secondary: '#835411',
      accent: '#C9902E',
      onAccent: '#2A1E10',
      danger: '#B42318',
    },
    dark: {
      text: '#EEEADF',
      textSecondary: '#A3A091',
      background: '#191A16',
      backgroundElement: '#24251F',
      backgroundSelected: '#30322A',
      border: '#383A31',
      tint: '#9DBB8C',
      onTint: '#191A16',
      secondary: '#E0A54C',
      accent: '#D9A443',
      onAccent: '#1F1608',
      danger: '#F2766B',
    },
    rooms: {
      light: { kitchen: '#974A22', pantry: '#3E5638', utility: '#835411', living: '#7A4A63', onRoom: '#FFFFFF' },
      dark: { kitchen: '#E39A62', pantry: '#9DBB8C', utility: '#E0A54C', living: '#D58E9E', onRoom: '#14110F' },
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
      light: { kitchen: '#984829', pantry: '#2D6170', utility: '#7D5A1E', living: '#2C4767', onRoom: '#FFFFFF' },
      dark: { kitchen: '#E38C64', pantry: '#7FB5C2', utility: '#D9B676', living: '#8FB0D6', onRoom: '#16191D' },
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
      light: { kitchen: '#A3452A', pantry: '#566131', utility: '#8A5A12', living: '#5A524C', onRoom: '#FFFFFF' },
      dark: { kitchen: '#E0784F', pantry: '#A8B66A', utility: '#D69A2D', living: '#C9B8A8', onRoom: '#1B1815' },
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
      tint: '#FF9F5A',
      onTint: '#1A1030',
      secondary: '#7FD8FF',
      accent: '#FF5FA2',
      onAccent: '#1A1030',
      danger: '#FF7A7A',
    },
    rooms: {
      light: { kitchen: '#A83C10', pantry: '#0B6E56', utility: '#7D5503', living: '#7B3FC4', onRoom: '#FFFFFF' },
      dark: { kitchen: '#FF8A3D', pantry: '#2FD3A6', utility: '#FFC24A', living: '#C77DFF', onRoom: '#14102A' },
    },
  },
};

export const DefaultThemeName: ThemeName = 'field';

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
