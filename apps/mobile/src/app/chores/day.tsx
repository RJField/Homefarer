import { CHORE_STATUS_LABEL, CHORE_STATUSES, choreRepeatLabel } from '@homefarer/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AvatarStack } from '@/components/avatar-stack';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Chip, ErrorText, Loading, Screen, TextField } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { api, type ChoreDayDetail } from '@/lib/api';
import { dayOf, longDay } from '@/lib/dates';
import { peopleOn, togglePerson, whoLabel } from '@/lib/people';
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
  const people = peopleOn(household, item.assigneeIds);
  const nobody = item.assigneeIds.length === 0;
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
  const mine = myId !== undefined && item.assigneeIds.includes(myId);
  const take = useMutation({
    mutationFn: async (): Promise<unknown> => {
      // A repeating chore: only this time. Otherwise the chore itself. Letting go leaves anyone sharing it on it.
      if (item.repeats) return api.setChoreDayAssignees(item.choreId, item.day, mine ? item.assigneeIds.filter((id) => id !== myId) : [myId!]);
      return mine ? api.letGoOfChore(item.choreId) : api.takeChore(item.choreId);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: keys.choreDay(item.choreId, item.day) });
      await Promise.all([qc.invalidateQueries({ queryKey: keys.chores }), qc.invalidateQueries({ queryKey: keys.plan })]);
    },
  });
  const pick = useMutation({
    mutationFn: (userIds: string[]) => api.setChoreDayAssignees(item.choreId, item.day, userIds),
    onSuccess: (next) => {
      refresh(next);
      qc.invalidateQueries({ queryKey: keys.plan });
    },
  });
  const usual = whoLabel(household, item.usualAssigneeIds, myId);
  const picked = pick.isPending ? pick.variables : item.assigneeIds;
  const shared = item.assigneeIds.length > 1;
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
              {nobody
                ? 'Nobody picked yet: anyone can do it'
                : shared
                  ? `${whoLabel(household, item.assigneeIds, myId)} share this one: one tick and it’s done for everyone`
                  : `${mine ? 'You do' : `${people[0]?.name ?? 'Someone'} does`} this one`}
              {item.reassigned ? ` (usually ${usual ? usual.replace(/^You\b/, 'you') : 'nobody'})` : ''}
            </ThemedText>
          </View>
          <AvatarStack people={people} size={shared ? 40 : 48} />
        </View>
        {item.notes ? <ThemedText type="small">{item.notes}</ThemedText> : null}
        {(nobody || mine) && !(item.repeats && canManage) ? (
          <Button
            kind={nobody ? 'primary' : 'secondary'}
            title={
              item.repeats
                ? nobody
                  ? "I'll do it this time"
                  : 'Let go of this time'
                : nobody
                  ? "I'll do it"
                  : shared
                    ? 'Let go, the others keep it'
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
                role="checkbox"
                label={item.usualAssigneeIds.includes(m.userId) ? `${m.name} (usual)` : m.name}
                selected={picked.includes(m.userId)}
                onPress={() => pick.mutate(togglePerson(picked, m.userId))}
              />
            ))}
            <Chip
              label={item.usualAssigneeIds.length === 0 ? 'Nobody (usual)' : 'Nobody'}
              selected={picked.length === 0}
              onPress={() => pick.mutate([])}
            />
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            Only changes {longDay(item.day)}. Pick more than one to share it. Change who usually does it on the chore.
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
            Only {nobody ? 'the person doing it' : whoLabel(household, item.assigneeIds, myId)} or an adult can change this. You can still leave a comment.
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
