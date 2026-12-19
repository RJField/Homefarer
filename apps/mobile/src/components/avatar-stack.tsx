import { StyleSheet, View } from 'react-native';

import { AvatarView, personKind } from '@/components/avatar';
import type { HouseholdMember } from '@/lib/api';

/** Everyone on a chore, overlapping a little: up to three faces, for a shared chore. */
export function AvatarStack({ people, size }: { people: HouseholdMember[]; size: number }) {
  if (people.length === 0) return null;
  const shown = people.slice(0, 3);
  return (
    <View style={styles.row} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {shown.map((p, i) => (
        <View key={p.userId} style={i > 0 ? { marginLeft: -size / 3 } : undefined}>
          <AvatarView avatar={p.avatar} fallbackKind={personKind(p.role)} seed={p.userId} size={size} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
});
