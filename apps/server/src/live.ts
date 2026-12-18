import type { WSContext } from "hono/ws";

import { afterCommit } from "./db/request";

/**
 * Live updates. Each open app keeps one WebSocket; when a shared record
 * changes, everyone who can see it gets a short message naming it, and the
 * app refetches. Messages carry ids only, never content.
 *
 * This is in-process, which is right for a single self-hosted server. Running
 * several server instances would need Postgres LISTEN/NOTIFY behind `notify`.
 */

export type LiveMessage = { type: "list"; id: string } | { type: "recipe"; id: string } | { type: "lists" } | { type: "plan" } | { type: "events" } | { type: "checkin"; id: string } | { type: "chat"; id: string } | { type: "household" } | { type: "trips" } | { type: "dietary" } | { type: "chores" } | { type: "staples" };

const sockets = new Map<string, Set<WSContext>>();

export function addSocket(userId: string, ws: WSContext): void {
  let set = sockets.get(userId);
  if (!set) sockets.set(userId, (set = new Set()));
  set.add(ws);
}

export function removeSocket(userId: string, ws: WSContext): void {
  const set = sockets.get(userId);
  set?.delete(ws);
  if (set?.size === 0) sockets.delete(userId);
}

/**
 * Sends a message to every open connection of the given users, once the
 * request's changes are saved: an app that refetches straight away must see
 * them, not the state from before.
 */
export function notify(userIds: Iterable<string>, message: LiveMessage): void {
  const ids = [...userIds];
  afterCommit(() => send(ids, message));
}

function send(userIds: string[], message: LiveMessage): void {
  const data = JSON.stringify(message);
  for (const userId of new Set(userIds)) {
    for (const ws of sockets.get(userId) ?? []) {
      try {
        ws.send(data);
      } catch {
        removeSocket(userId, ws);
      }
    }
  }
}

export function connectionCount(): number {
  let n = 0;
  for (const set of sockets.values()) n += set.size;
  return n;
}
