import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { ROOM_STYLE_LABELS, type RoomStyleChoice } from '@homefarer/shared';

import { DefaultThemeName, Themes, type ThemeName } from '@/constants/theme';
import { track } from './analytics';

/** Follow the device, or always use one mode. */
export type Mode = 'system' | 'light' | 'dark';

export type Appearance = {
  theme: ThemeName;
  mode: Mode;
  /** How the rooms' scenes are furnished, or a different style each day. */
  roomStyle: RoomStyleChoice;
  /** Lay the season's touches (lights, blossom, leaves, snow) over the scenes. */
  seasonal: boolean;
};

type Value = Appearance & {
  /** False until the saved choice has been read, so the app can wait before it shows anything. */
  ready: boolean;
  setTheme: (theme: ThemeName) => void;
  setMode: (mode: Mode) => void;
  setRoomStyle: (roomStyle: RoomStyleChoice) => void;
  setSeasonal: (seasonal: boolean) => void;
};

// A choice for this device, like a phone's own settings: it isn't account data, so it stays after signing out.
const KEY = 'homefarer-appearance';
const DEFAULT: Appearance = { theme: DefaultThemeName, mode: 'system', roomStyle: 'classic', seasonal: false };

const Context = createContext<Value>({
  ...DEFAULT,
  ready: true,
  setTheme: () => {},
  setMode: () => {},
  setRoomStyle: () => {},
  setSeasonal: () => {},
});

function parse(raw: string | null): Appearance {
  try {
    const saved = raw ? (JSON.parse(raw) as Partial<Appearance>) : {};
    return {
      theme: saved.theme && saved.theme in Themes ? saved.theme : DEFAULT.theme,
      mode: saved.mode === 'light' || saved.mode === 'dark' ? saved.mode : 'system',
      roomStyle: saved.roomStyle && saved.roomStyle in ROOM_STYLE_LABELS ? saved.roomStyle : DEFAULT.roomStyle,
      seasonal: saved.seasonal === true,
    };
  } catch {
    return DEFAULT;
  }
}

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearance] = useState<Appearance>(DEFAULT);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => setAppearance(parse(raw)))
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, []);

  const update = useCallback((change: Partial<Appearance>) => {
    setAppearance((current) => {
      const next = { ...current, ...change };
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  }, []);

  const value = useMemo<Value>(
    () => ({
      ...appearance,
      ready,
      setTheme: (theme) => {
        update({ theme });
        track('theme_changed', { theme });
      },
      setMode: (mode) => {
        update({ mode });
        track('light_dark_changed', { mode });
      },
      setRoomStyle: (roomStyle) => update({ roomStyle }),
      setSeasonal: (seasonal) => update({ seasonal }),
    }),
    [appearance, ready, update],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAppearance() {
  return useContext(Context);
}
