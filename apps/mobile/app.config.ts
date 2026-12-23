import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json holds the settings. This adds what differs per Android build, which the build workflow
 * (.github/workflows/android.yml) passes in:
 *
 * - HOMEFARER_VARIANT=test: "Homefarer Test", with its own app id, so it installs beside the real app. Test builds
 *   are signed with a key everyone has, so they must never pass for the real one.
 * - HOMEFARER_APP_VERSION and HOMEFARER_BUILD_NUMBER: Android only installs an update with a higher build number.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const test = process.env.HOMEFARER_VARIANT === 'test';
  const build = Number(process.env.HOMEFARER_BUILD_NUMBER) || undefined;
  return {
    ...config,
    name: test ? 'Homefarer Test' : config.name!,
    slug: config.slug!,
    version: process.env.HOMEFARER_APP_VERSION || config.version,
    android: {
      ...config.android,
      ...(test ? { package: `${config.android!.package}.test` } : {}),
      ...(build ? { versionCode: build } : {}),
    },
  };
};
