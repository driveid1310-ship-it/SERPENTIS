# SERPENTIS Mobile Maestro E2E Smoke Suite

Device/emulator smoke flows for `com.serpentis.app`.

## Prerequisites
- Install [Maestro CLI](https://maestro.mobile.dev/) locally (`maestro --version`).
- Boot an Android emulator or connect a physical device (`adb devices`).
- Install either a debug build (`cd mobile && npm run android`) or release APK (`adb install mobile/android/app/build/outputs/apk/release/app-release.apk`).

## Running
Unauthenticated onboarding flow:
```bash
maestro test mobile/.maestro/01-auth-and-onboarding.yaml
```

Full authenticated smoke suite (supply test-only citizen credentials, never production admin accounts or committed secrets):
```bash
MAESTRO_EMAIL="citizen-test@example.com" MAESTRO_PASSWORD="YourTestPassword123!" maestro test mobile/.maestro/
```
