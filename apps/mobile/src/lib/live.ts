import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { sessionCookie } from './auth';
import { keys } from './queries';
import { serverUrl } from './server';

type LiveMessage = { type: 'list'; id: string } | { type: 'recipe'; id: string } | { type: 'lists' } | { type: 'plan' } | { type: 'events' } | { type: 'checkin'; id: string } | { type: 'chat'; id: string } | { type: 'household' } | { type: 'trips' } | { type: 'dietary' } | { type: 'chores' } | { type: 'staples' };

/**
 * Keeps a live connection to the server while signed in and the app is in
 * front, and refreshes whatever the server says changed. Reconnects with a
 * growing pause, and refreshes everything after a reconnect in case
 * something was missed.
 */
export function useLiveUpdates(enabled: boolean) {
  const qc = useQueryClient();

  useEffect(() => {
    if (!enabled) return;
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let stopped = false;

    const url = `${serverUrl().replace(/^http/, 'ws')}/api/live`;

    async function connect() {
      const cookie = await sessionCookie();
      // Reading the cookie takes a moment, so another connection may be open by now.
      if (stopped || socket || AppState.currentState === 'background') return;
      // React Native's WebSocket takes headers as a third argument; browsers send the cookie themselves.
      socket =
        Platform.OS === 'web'
          ? new WebSocket(url)
          : new (WebSocket as unknown as new (u: string, p: undefined, o: object) => WebSocket)(url, undefined, {
              headers: { Cookie: cookie },
            });

      socket.onopen = () => {
        if (attempts > 0) qc.invalidateQueries();
        attempts = 0;
      };
      socket.onmessage = (event) => {
        const message = JSON.parse(String(event.data)) as LiveMessage;
        if (message.type === 'household') {
          // Someone joined or left: who sees what may have changed everywhere.
          qc.invalidateQueries();
          return;
        }
        if (message.type === 'chat') {
          qc.invalidateQueries({ queryKey: keys.chats, exact: true });
          qc.invalidateQueries({ queryKey: keys.chat(message.id) });
          // Votes and decisions on meal suggestions arrive as household chat updates.
          qc.invalidateQueries({ queryKey: keys.proposals });
          return;
        }
        if (message.type === 'trips') {
          qc.invalidateQueries({ queryKey: keys.trips });
          return;
        }
        if (message.type === 'checkin') {
          qc.invalidateQueries({ queryKey: keys.checkins });
          return;
        }
        if (message.type === 'chores') {
          qc.invalidateQueries({ queryKey: keys.chores });
          // Meals show who cooks them.
          qc.invalidateQueries({ queryKey: keys.plan });
          return;
        }
        if (message.type === 'events') {
          qc.invalidateQueries({ queryKey: keys.events });
          return;
        }
        if (message.type === 'dietary') {
          // Someone's dietary needs changed: the household list, the plan's warnings and recipes' warnings follow.
          qc.invalidateQueries({ queryKey: keys.me });
          qc.invalidateQueries({ queryKey: keys.plan });
          qc.invalidateQueries({ queryKey: keys.recipes });
          return;
        }
        if (message.type === 'staples') {
          qc.invalidateQueries({ queryKey: keys.ingredientCategories });
          qc.invalidateQueries({ queryKey: keys.staplesToConfirm });
          qc.invalidateQueries({ queryKey: keys.checkins });
          return;
        }
        if (message.type === 'plan') {
          qc.invalidateQueries({ queryKey: keys.plan });
          return;
        }
        if (message.type === 'recipe') {
          qc.invalidateQueries({ queryKey: keys.recipes, exact: true });
          qc.invalidateQueries({ queryKey: keys.recipe(message.id) });
          return;
        }
        qc.invalidateQueries({ queryKey: keys.lists, exact: true });
        qc.invalidateQueries({ queryKey: keys.archivedLists, exact: true });
        if (message.type === 'list') {
          qc.invalidateQueries({ queryKey: keys.list(message.id) });
          // What a swap would add or take off depends on what's on the list.
          qc.invalidateQueries({ queryKey: keys.mealSwaps });
          // A trip's progress counts the list's ticks.
          qc.invalidateQueries({ queryKey: keys.trips });
        }
      };
      socket.onclose = () => {
        socket = null;
        if (stopped) return;
        attempts += 1;
        retry = setTimeout(connect, Math.min(30_000, 1_000 * 2 ** Math.min(attempts, 5)));
      };
    }

    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active' && !socket) {
        clearTimeout(retry);
        connect();
      } else if (state === 'background') {
        socket?.close();
      }
    });

    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      appState.remove();
      socket?.close();
    };
  }, [enabled, qc]);
}
