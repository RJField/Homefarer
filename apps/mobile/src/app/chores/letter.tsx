import { router } from 'expo-router';

import { PhotoPages } from '@/components/photo-pages';
import { track } from '@/lib/analytics';
import { api, ApiError } from '@/lib/api';
import { today } from '@/lib/dates';
import { setLetter } from '@/lib/letter';
import { RequireSession } from '@/lib/session';

/** Photos of a letter, read into chores and calendar events to check. For the owner and adults. */
export default function LetterScreen() {
  return (
    <RequireSession>
      <PhotoPages
        words={{
          thing: 'letter',
          reading: 'You check everything it finds before it’s added.',
          deleted: 'once you’ve checked what it found',
        }}
        read={(pages) => api.readLetterPhotos(pages, today())}
        onRead={(reading, pages) => {
          track('letter_read', { from: 'photo', ok: true, pages: pages.length, items: reading.items.length });
          setLetter({ ...reading, uris: pages.map((p) => p.uri) });
          router.replace('/chores/letter-check');
        }}
        onFailed={(e, pages) =>
          track('letter_read', { from: 'photo', ok: false, pages: pages.length, ...(e instanceof ApiError && e.code ? { code: e.code } : {}) })
        }
      />
    </RequireSession>
  );
}
