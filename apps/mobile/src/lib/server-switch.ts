import { persister, queryClient } from './queries';
import { setServer } from './server';
import { forgetSignedIn } from './session';

/**
 * Moves the phone app to another server: what it kept from the old one goes,
 * the session included, and the app starts again on the new one.
 */
export async function moveToServer(origin: string) {
  await queryClient.cancelQueries();
  queryClient.clear();
  await persister.removeClient();
  forgetSignedIn();
  await setServer(origin);
}
