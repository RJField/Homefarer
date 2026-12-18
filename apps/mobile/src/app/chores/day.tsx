import { CHORE_STATUS_LABEL, CHORE_STATUSES, choreRepeatLabel } from '@homefarer/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AvatarView, personKind } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api, type ChoreDayDetail } from '@/lib/api';
import { dayOf, longDay } from '@/lib/dates';
import { keys, useMe } from '@/lib/queries';
import { RequireSession } from '@/lib/session';

/** One time a chore comes up (`?id=&day=`): how it went, and comments. */
export default function ChoreDayScreen() {
  return (
    <RequireSession>
      <ChoreDayLoader />
    </RequireSession>
  );
}

function ChoreDayLoader() {
  const { id, day } = useLocalSearchParams<{ id: string; day: string }>();
  const detail = useQuery({ queryKey: keys.choreDay(id, day), queryFn: () => api.choreDay(id, day) });
  if (detail.isPending) return <Loading />;
  if (!detail.data) {
    return (
      <Screen>
        <ErrorText error={detail.error ?? 'Chore not found'} />
      </Screen>
    );
  }
  return <ChoreDayView item={detail.data} />;
}

function ChoreDayView({ item }: { item: ChoreDayDetail }) {
  const qc = useQueryClient();
  const me = useMe();
  const household = me.data?.households[0];
  const name = (userId: string | null) => household?.members.find((m) => m.userId === userId)?.name ?? 'Someone';
  const person = household?.members.find((m) => m.userId === item.assigneeId);
  const pet = household?.pets.find((p) => p.id === item.petId);
  const canManage = household?.role !== 'child';
  const [comment, setComment] = useState('');

  const refresh = (next?: ChoreDayDetail) => {
    if (next) qc.setQueryData(keys.choreDay(item.choreId, item.day), next);
    qc.invalidateQueries({ queryKey: keys.chores });
  };
  const status = useMutation({ mutationFn: (s: (typeof CHORE_STATUSES)[number]) => api.setChoreStatus(item.choreId, item.day, s), onSuccess: refresh });
  const add = useMutation({
    mutationFn: () => api.addChoreComment(item.choreId, item.day, comment.trim()),
    onSuccess: (next) => {
      setComment('');
      refresh(next);
    },
  });
  const myId = me.data?.user.id;
  const take = useMutation({
    mutationFn: async (): Promise<unknown> => {
      // A repeating chore: only this time. Otherwise the chore itself.
      if (item.repeats) return api.setChoreDayAssignee(item.choreId, item.day, item.assigneeId === myId ? null : myId!);
      return item.assigneeId === myId ? api.letGoOfChore(item.choreId) : api.takeChore(item.choreId);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.choreDay(item.choreId, item.day) });
      await Promise.all([qc.invalidateQueries({ queryKey: keys.chores }), qc.invalidateQueries({ queryKey: keys.plan })]);
    },
  });
  const pick = useMutation({
    mutationFn: (userId: string | null) => api.setChoreDayAssignee(item.choreId, item.day, userId),
    onSuccess: (next) => {
      refresh(next);
      qc.invalidateQueries({ queryKey: keys.plan });
    },
  });
  const usual = household?.members.find((m) => m.userId === item.usualAssigneeId);
  const remove = useMutation({ mutationFn: (commentId: string) => api.removeChoreComment(item.choreId, item.day, commentId), onSuccess: () => refresh() });

  return (
    <Screen>
      <Stack.Screen options={{ title: item.title }} />
      <Card>
        <View style={styles.head}>
          <View style={styles.flex}>
            <ThemedText type="smallBold">{pet ? `${item.title} · for ${pet.name}` : item.title}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {longDay(item.day)}
              {item.time ? ` at ${item.time}` : ''}
              {item.mealId ? ' · goes with the meal plan' : ` · ${choreRepeatLabel(item)}`}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {person ? `${person.userId === myId ? 'You do' : `${person.name} does`} this one` : 'Nobody picked yet: anyone can do it'}
              {item.reassigned ? ` (usually ${usual ? (usual.userId === myId ? 'you' : usual.name) : 'nobody'})` : ''}
            </ThemedText>
          </View>
          {person ? <AvatarView avatar={person.avatar} fallbackKind={personKind(person.role)} seed={person.userId} size={48} /> : null}
        </View>
        {item.notes ? <ThemedText type="small">{item.notes}</ThemedText> : null}
        {(item.assigneeId === null || item.assigneeId === myId) && !(item.repeats && canManage) ? (
          <Button
            kind={item.assigneeId === null ? 'primary' : 'secondary'}
            title={
              item.repeats
                ? item.assigneeId === null
                  ? "I'll do it this time"
                  : 'Let go of this time'
                : item.assigneeId === null
                  ? "I'll do it"
                  : 'Let go, someone else can take it'
            }
            onPress={() => take.mutate()}
            busy={take.isPending}
          />
        ) : null}
        {item.mealId ? (
          <Button kind="secondary" title="Open the meal" onPress={() => router.push({ pathname: '/plan/meal', params: { id: item.mealId!, day: item.day } })} />
        ) : null}
        <ErrorText error={take.error} />
      </Card>

      {item.repeats && canManage ? (
        <Card>
          <ThemedText type="smallBold">Who does it this time</ThemedText>
          <View style={styles.chips}>
            {household?.members.map((m) => (
              <Chip
                key={m.userId}
                label={m.userId === item.usualAssigneeId ? `${m.name} (usual)` : m.name}
                selected={(pick.isPending ? pick.variables : item.assigneeId) === m.userId}
                onPress={() => pick.mutate(m.userId)}
              />
            ))}
            <Chip
              label={item.usualAssigneeId === null ? 'Nobody (usual)' : 'Nobody'}
              selected={(pick.isPending ? pick.variables : item.assigneeId) === null}
              onPress={() => pick.mutate(null)}
            />
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            Only changes {longDay(item.day)}. Change who usually does it on the chore.
          </ThemedText>
          <ErrorText error={pick.error} />
        </Card>
      ) : null}

      <Card>
        <ThemedText type="smallBold">How did it go?</ThemedText>
        <View style={styles.chips}>
          {CHORE_STATUSES.map((s) => (
            <Chip
              key={s}
              label={CHORE_STATUS_LABEL[s]}
              selected={(status.isPending ? status.variables : item.status) === s}
              onPress={() => status.mutate(s)}
            />
          ))}
        </View>
        {item.statusBy && item.statusAt ? (
          <ThemedText type="small" themeColor="textSecondary">
            {CHORE_STATUS_LABEL[item.status]}: {item.statusBy === me.data?.user.id ? 'you' : name(item.statusBy)}, {dayOf(item.statusAt).toLowerCase()}
          </ThemedText>
        ) : null}
        {!item.canSetStatus ? (
          <ThemedText type="small" themeColor="textSecondary">
            Only {person?.name ?? 'the person doing it'} or an adult can change this. You can still leave a comment.
          </ThemedText>
        ) : null}
        <ErrorText error={status.error} />
      </Card>

      <Card>
        <ThemedText type="smallBold">Comments</ThemedText>
        {item.comments.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            None yet. Note anything the next person should know, like "Out of bin bags".
          </ThemedText>
        ) : null}
        {item.comments.map((c) => (
          <View key={c.id} style={styles.comment}>
            <View style={styles.flex}>
              <ThemedText type="small" themeColor="textSecondary">
                {c.mine ? 'You' : name(c.authorId)} · {dayOf(c.createdAt)}
              </ThemedText>
              <ThemedText type="small">{c.body}</ThemedText>
            </View>
            {c.mine ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Remove comment" onPress={() => remove.mutate(c.id)} hitSlop={8}>
                <ThemedText type="small" themeColor="textSecondary">
                  Remove
                </ThemedText>
              </Pressable>
            ) : null}
          </View>
        ))}
        <TextField value={comment} onChangeText={setComment} placeholder="Add a comment" multiline />
        <ErrorText error={add.error ?? remove.error} />
        <Button kind="secondary" title="Post comment" onPress={() => add.mutate()} busy={add.isPending} disabled={!comment.trim()} />
      </Card>

      {canManage && !item.mealId ? (
        <Button kind="secondary" title="Change this chore" onPress={() => router.push({ pathname: '/chores/edit', params: { id: item.choreId } })} />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  flex: { flex: 1, gap: Spacing.half },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  comment: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
});
