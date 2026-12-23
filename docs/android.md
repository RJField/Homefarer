# The Android app

The Android app is the same code as the web app, built with Expo. It isn't on Google Play yet. GitHub builds it as an APK, a file you install yourself.

## Get it

1. On GitHub, open [Actions, Android app](https://github.com/RJField/Homefarer/actions/workflows/android.yml), then the newest run with a green tick. You need to be signed in to GitHub.
2. Under **Artifacts**, download the `.apk` file, on the phone or on a computer to send across.
3. Open it on the phone. Android asks whether to allow installs from the app you opened it with, once.
4. Enter your server's address, the one you use in a browser. An `http://` address works only for a server on your own network, such as `http://192.168.1.20:3000`. Anywhere else needs https.

Until the app has its own signing key (below), builds are called **Homefarer Test**. They install beside the real app rather than replacing it, and are signed with the key every Expo project starts with. Anyone could make an "update" with that key, so only install test builds from here.

The app keeps nothing in Android's backups to Google: it's all on your server.

## Set up the signing key

Android only accepts an update signed with the same key as the app it replaces, so make the key once and keep it for good. If it's lost, everyone has to uninstall and start again. If it's stolen, someone else can sign updates.

```bash
keytool -genkeypair -v -keystore homefarer.keystore -alias homefarer \
  -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Homefarer"
base64 -w0 homefarer.keystore    # on a Mac: base64 -i homefarer.keystore
```

Keep `homefarer.keystore` and its password in your password manager. Never commit them. Then, in the repository's **Settings, Secrets and variables, Actions**, add:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | What the `base64` command printed |
| `ANDROID_KEYSTORE_PASSWORD` | The password you gave `keytool` |

From the next build on `main`, the app is plain **Homefarer**. Pull requests always build the test app and never see the key.

## How it's tried

Each build is opened on an Android 16 emulator, with a real server and the demo household: connecting over http, signing in, making a list, sending a chat message and leaving cook mode with the back button. The steps are in [`apps/mobile/.maestro/smoke.yaml`](../apps/mobile/.maestro/smoke.yaml), and each run keeps its screenshots under **Artifacts**.

To build it yourself, with the Android SDK and Java 17 installed: `cd apps/mobile`, `npx expo prebuild --platform android`, then `cd android && ./gradlew assembleRelease`.
