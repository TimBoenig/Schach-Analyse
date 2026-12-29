#!/usr/bin/env bash
# Installs the built APK on the running emulator, opens it and fails when it crashes.
set -eu
apk=android/app/build/outputs/apk/release/app-release-unsigned.apk
tools=$(ls -d "$ANDROID_HOME"/build-tools/3[56].* | tail -1)
keytool -genkeypair -keystore /tmp/test.jks -alias t -keyalg RSA -dname CN=test -storepass testtest >/dev/null 2>&1
"$tools/apksigner" sign --ks /tmp/test.jks --ks-pass pass:testtest --out /tmp/test.apk "$apk"
adb install /tmp/test.apk
adb logcat -c
# Twice: the second start takes another path through the launcher.
for _ in 1 2; do
  adb shell am start -W -n com.endgameking.app/com.google.androidbrowserhelper.trusted.LauncherActivity
  sleep 15
done
adb logcat -d -b crash
adb shell dumpsys activity activities | grep -m3 -i "resumedactivity" || true
if adb logcat -d -b crash | grep -q com.endgameking.app; then
  echo "The app crashed on launch."
  exit 1
fi
