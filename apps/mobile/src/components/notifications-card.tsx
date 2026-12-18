import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { StyleSheet, Switch, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api } from '@/lib/api';
import { currentSubscription, pushSupported, turnOffPush, turnOnPush } from '@/lib/push';
import { isIosBrowserTab } from '@/lib/web-app';

const devicesKey = ['push-devices'];
const hereKey = ['push-here'];
const settingsKey = ['push-settings'];

/** Turn notifications on or off for this device, and see the other devices that have them. */
export function NotificationsCard() {
  const qc = useQueryClient();
  const supported = pushSupported();
  const here = useQuery({ queryKey: hereKey, enabled: supported, queryFn: async () => (await currentSubscription())?.endpoint ?? null });
  const devices = useQuery({ queryKey: devicesKey, enabled: supported, queryFn: api.pushDevices });
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: hereKey }), qc.invalidateQueries({ queryKey: devicesKey })]);
  const on = useMutation({ mutationFn: turnOnPush, onSettled: refresh });
  const off = useMutation({ mutationFn: turnOffPush, onSettled: refresh });
  const remove = useMutation({ mutationFn: api.removePushDevice, onSettled: refresh });
  const test = useMutation({ mutationFn: api.testPush });
  const isOn = Boolean(here.data);
  const settings = useQuery({ queryKey: settingsKey, enabled: supported, queryFn: api.notificationSettings });
  const setSettings = useMutation({
    mutationFn: api.setNotificationSettings,
    onMutate: (next) => qc.setQueryData(settingsKey, next),
    onSettled: () => qc.invalidateQueries({ queryKey: settingsKey }),
  });

  return (
    <Card>
      <ThemedText type="smallBold">Notifications</ThemedText>
      {!supported ? (
        <ThemedText type="small" themeColor="textSecondary">
          {isIosBrowserTab()
            ? 'To get notifications on this iPhone or iPad, add Homefarer to your Home Screen: tap the Share button, then "Add to Home Screen". Then open Homefarer from its icon and turn them on here.'
            : "This browser can't show notifications. The phone apps will get notifications in a later update."}
        </ThemedText>
      ) : (
        <>
          <ThemedText type="small" themeColor="textSecondary">
            Hear about new chat messages, and when someone goes shopping, on this device. Notifications say who wrote, never what they wrote.
          </ThemedText>
          {devices.data?.map((d) => (
            <View key={d.id} style={styles.row}>
              <ThemedText style={styles.flex}>{d.device ?? 'A device'}</ThemedText>
              <Button kind="danger" title="Remove" onPress={() => remove.mutate(d.id)} />
            </View>
          ))}
          {isOn ? (
            <View style={styles.row}>
              <Button kind="secondary" title="Send a test" onPress={() => test.mutate()} busy={test.isPending} />
              <Button kind="secondary" title="Turn off on this device" onPress={() => off.mutate()} busy={off.isPending} />
            </View>
          ) : (
            <Button kind="secondary" title="Turn on for this device" onPress={() => on.mutate()} busy={on.isPending} />
          )}
          {devices.data?.length ? (
            <View style={styles.row}>
              <ThemedText style={styles.flex}>When someone goes shopping</ThemedText>
              <Switch
                accessibilityLabel="Notify me when someone goes shopping"
                value={settings.data?.shoppingTrips ?? true}
                onValueChange={(shoppingTrips) => setSettings.mutate({ shoppingTrips })}
              />
            </View>
          ) : null}
          {test.isSuccess ? (
            <ThemedText type="small" themeColor="textSecondary">
              Test sent. It should appear in a moment.
            </ThemedText>
          ) : null}
          <ErrorText error={on.error ?? off.error ?? remove.error ?? test.error ?? setSettings.error ?? devices.error} />
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  flex: { flex: 1 },
});
