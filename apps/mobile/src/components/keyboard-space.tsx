import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useKeyboardShown } from '@/components/app-tab-bar';

const android = Platform.OS === 'android';

/**
 * Keeps what's inside above the keyboard on Android, where apps draw edge to edge and the system no longer shrinks
 * the window for it. Goes around something that fills its window: all the screens, or a sheet's Modal, which is a
 * window of its own. Elsewhere it's a plain view.
 */
export function KeyboardSpace({ style, children }: { style: StyleProp<ViewStyle>; children: ReactNode }) {
  if (!android) {
    return (
      <View pointerEvents="box-none" style={style}>
        {children}
      </View>
    );
  }
  return (
    <KeyboardAvoidingView pointerEvents="box-none" behavior="padding" style={style}>
      {children}
    </KeyboardAvoidingView>
  );
}

/** The space to leave for the system's bar at the bottom. On Android none while typing: the keyboard is over it. */
export function useBottomInset(): number {
  const { bottom } = useSafeAreaInsets();
  const keyboard = useKeyboardShown();
  return android && keyboard ? 0 : bottom;
}
