import type { EventHelper } from '@homefarer/shared';

const first = (name: string) => name.trim().split(/\s+/)[0] || name;

/** Someone asked by text to help with an event, in a few words for its row: "Ruth said yes". Null once it's called off. */
export function helperLabel(h: Pick<EventHelper, 'name' | 'status' | 'outdated'>): string | null {
  if (h.status === 'cancelled') return null;
  if (h.outdated) return `${first(h.name)} has the old time`;
  return h.status === 'yes' ? `${first(h.name)} said yes` : h.status === 'no' ? `${first(h.name)} can't` : `asked ${first(h.name)}`;
}
