import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { PhotoPages } from '@/components/photo-pages';
import { track } from '@/lib/analytics';
import { api, ApiError } from '@/lib/api';
import { setDraft } from '@/lib/draft';
import { clearPendingPages, pendingPages } from '@/lib/recipe-photos';
import { RequireSession } from '@/lib/session';

/** The pages of a recipe from photos, on their way to the check screen. */
export default function PhotosScreen() {
  const [start] = useState(pendingPages);
  useEffect(clearPendingPages, []);
  return (
    <RequireSession>
      <PhotoPages
        words={{
          thing: 'recipe',
          reading: 'The AI also sorts the ingredients and amounts, and moves the prep up front.',
          deleted: 'once the recipe is saved',
        }}
        start={start}
        read={api.importRecipePhotos}
        onRead={(draft, pages) => {
          track('recipe_import', { from: 'photo', ok: true, pages: pages.length });
          setDraft({ ...draft, photos: draft.photos ? { ...draft.photos, uris: pages.map((p) => p.uri) } : undefined });
          router.replace('/recipes/edit');
        }}
        onFailed={(e, pages) =>
          track('recipe_import', { from: 'photo', ok: false, pages: pages.length, ...(e instanceof ApiError && e.code ? { code: e.code } : {}) })
        }
      />
    </RequireSession>
  );
}
