# Android app

A Trusted Web Activity: the phone's browser (Chrome) shows https://endgameking.com full screen under its own icon.
There is no app code; a site release reaches the app at once. A new APK is only needed when something in this folder changes.

1. Raise `versionCode` and `versionName` in `app/build.gradle`, push: the "Android app" workflow builds the APK without a signature.
2. Download it from the draft release "Android app (unsigned build)" and sign it:
   `apksigner sign --ks endgameking.jks --ks-pass file:keystore-passwort.txt --out EndGameKing.apk app-release-unsigned.apk`
3. Put the signed file into `download/` (replacing the old one): that is the public download link for phones.

The key and its password are not in this public repository. Every update must be signed with the same key, and
`web/public/.well-known/assetlinks.json` must name its SHA-256 fingerprint (plus Google's own one if the app goes on
Google Play); otherwise the browser's address bar shows inside the app.
