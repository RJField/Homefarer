/**
 * Learn more about light and dark modes:
 * https://docs.expo.dev/guides/color-schemes/
 */

import { Themes } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useAppearance } from '@/lib/appearance';

/** Light or dark, after the person's choice in Appearance: their device's setting unless they picked one. */
export function useScheme(): 'light' | 'dark' {
  const device = useColorScheme();
  const { mode } = useAppearance();
  if (mode !== 'system') return mode;
  return device === 'dark' ? 'dark' : 'light';
}

/** The colours of the theme the person picked, in the current mode. */
export function useTheme() {
  const { theme } = useAppearance();
  return Themes[theme][useScheme()];
}
