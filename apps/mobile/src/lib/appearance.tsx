import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { DefaultThemeName, Themes, type ThemeName } from '@/constants/theme';

/** Follow the device, or always use one mode. */
export type Mode = 'system' | 'light' | 'dark';

export type Appearance = { theme: ThemeName; mode: Mode };

type Value = Appearance & {
  /** False until the saved choice has been read, so the app can wait before it shows anything. */
  ready: boolean;
  setTheme: (theme: ThemeName) => void;
  setMode: (mode: Mode) => void;
};

// A choice for this device, like a phone's own settings: it isn't account data, so it stays after signing out.
const KEY = 'homefarer-appearance';
const DEFAULT: Appearance = { theme: DefaultThemeName, mode: 'system' };

const Context = createContext<Value>({ ...DEFAULT, ready: true, setTheme: () => {}, setMode: () => {} });

function parse(raw: string | null): Appearance {
  try {
    const saved = raw ? (JSON.parse(raw) as Partial<Appearance>) : {};
    return {
      theme: saved.theme && saved.theme in Themes ? saved.theme : DEFAULT.theme,
      mode: saved.mode === 'light' || saved.mode === 'dark' ? saved.mode : 'system',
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
      setTheme: (theme) => update({ theme }),
      setMode: (mode) => update({ mode }),
    }),
    [appearance, ready, update],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAppearance() {
  return useContext(Context);
}
