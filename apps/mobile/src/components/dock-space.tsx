import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import { KeyboardSpace } from '@/components/keyboard-space';

const DockSpace = createContext(0);

/**
 * How much of the bottom of the screen the floating menu (and the shopping bar above it) covers, from the screen's
 * bottom edge. Pages scroll under the menu, so they pad their last card by this much to be able to scroll it clear.
 * 0 when the menu is hidden, such as while typing.
 */
export function useDockSpace() {
  return useContext(DockSpace);
}

/**
 * For a screen with its own bar floating just above the menu, such as the shopping list's: the page under it pads by
 * the menu and the bar together, so its last row can still be scrolled clear of both.
 */
export function RaiseDock({ by, children }: { by: number; children: ReactNode }) {
  const space = useContext(DockSpace);
  return <DockSpace.Provider value={space + by}>{children}</DockSpace.Provider>;
}

/**
 * Lays the screens out full height, with the menu floating over their bottom edge, and tells the screens how tall it is.
 * `dock` is what floats: the shopping bar and the menu.
 */
export function DockLayout({ children, dock }: { children: ReactNode; dock: ReactNode }) {
  const [space, setSpace] = useState(0);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const next = Math.ceil(e.nativeEvent.layout.height);
    setSpace((was) => (was === next ? was : next));
  }, []);
  return (
    <DockSpace.Provider value={space}>
      <KeyboardSpace style={styles.fill}>
        {children}
        <View pointerEvents="box-none" style={styles.dock} onLayout={onLayout}>
          {dock}
        </View>
      </KeyboardSpace>
    </DockSpace.Provider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0 },
});
