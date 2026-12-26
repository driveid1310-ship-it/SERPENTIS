import fs from 'node:fs';
import path from 'node:path';
import {
  getSocketUrl,
  resolveEnvironmentConfig,
  validateProductionApiUrl,
} from '../src/config/env';

describe('Phase 7 — Android Release Configuration & ProGuard Readiness', () => {
  it('enforces HTTPS-only public API endpoints in release builds', () => {
    expect(validateProductionApiUrl('https://serpentis-api.onrender.com/api')).toEqual({
      valid: true,
      normalizedUrl: 'https://serpentis-api.onrender.com/api',
      error: null,
    });
    expect(getSocketUrl('https://serpentis-api.onrender.com/api')).toBe(
      'https://serpentis-api.onrender.com',
    );

    const blockedUrls = [
      '',
      'http://serpentis-api.onrender.com/api',
      'http://10.0.2.2:5000/api',
      'https://127.0.0.1:5000/api',
      'https://localhost:5000/api',
      'https://192.168.1.25:5000/api',
    ];
    for (const url of blockedUrls) {
      const res = resolveEnvironmentConfig({ isDev: false, nativeApiBaseUrl: url });
      expect(res.IS_PRODUCTION).toBe(true);
      expect(res.CONFIG_ERROR).toBeTruthy();
    }
  });

  it('prevents debug signing/cleartext leaks in build.gradle and covers native modules in ProGuard rules', () => {
    const appBuildGradle = fs.readFileSync(
      path.resolve(__dirname, '../android/app/build.gradle'),
      'utf8',
    );
    const proguardRules = fs.readFileSync(
      path.resolve(__dirname, '../android/app/proguard-rules.pro'),
      'utf8',
    );

    const releaseSection =
      (appBuildGradle.split('buildTypes {')[1] ?? '').split('release {')[1] ?? '';
    expect(releaseSection).toContain('usesCleartextTraffic: "false"');
    expect(releaseSection).toContain('minifyEnabled enableProguardInReleaseBuilds');
    expect(releaseSection).not.toContain('signingConfigs.debug');

    expect(proguardRules).toContain('com.serpentis.app.SerpentisConfigModule');
    expect(proguardRules).toContain('com.serpentis.app.SerpentisNotificationModule');
    expect(proguardRules).toContain('org.maplibre.**');
    expect(proguardRules).toContain('com.oblador.keychain.**');
    expect(proguardRules).toContain('com.swmansion.reanimated.**');
  });
});
