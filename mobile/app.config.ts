import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Release settings on top of app.json (which stays the base for everything else).
 *
 * A build is a *release* when EAS builds the "production" profile (EAS_BUILD_PROFILE=production) or when
 * APP_ENV=production is set by hand. Releases:
 *  - must have an https EXPO_PUBLIC_API_URL that is not a local address (the build fails otherwise);
 *  - get iOS App Transport Security with no arbitrary loads (HTTPS only, no localhost exception);
 *  - drop Android permissions that libraries add but StayHail never uses.
 * Development and preview builds keep the defaults, so `npx expo start`, simulators and LAN testing
 * against http://localhost / http://<PC IP> keep working.
 */
const RELEASE = process.env.EAS_BUILD_PROFILE === 'production' || process.env.APP_ENV === 'production';

// Added by React Native / expo-image-picker but not needed:
// - SYSTEM_ALERT_WINDOW: only the development overlay uses it;
// - READ/WRITE_EXTERNAL_STORAGE: the picker uses the system photo picker and the camera writes to the
//   app's own cache, neither of which needs storage permission. (CAMERA and RECORD_AUDIO stay: hosts film
//   videos of their place, with sound.)
const UNUSED_ANDROID_PERMISSIONS = [
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.WRITE_EXTERNAL_STORAGE',
];

function checkReleaseApiUrl() {
  const raw = process.env.EXPO_PUBLIC_API_URL ?? '';
  let url: URL | null = null;
  try {
    url = new URL(raw);
  } catch {
    url = null;
  }
  const local = !url || /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1\]?$)/.test(url.hostname) || url.hostname.endsWith('.local');
  if (url && url.protocol === 'https:' && !local) return;
  const message =
    `Release build needs EXPO_PUBLIC_API_URL=https://api.<your-domain> (got "${raw || 'nothing'}"). ` +
    'Set it for the EAS "production" environment: see mobile/RELEASE.md.';
  // On the EAS build server (or with APP_ENV=production) this stops the build. While the EAS CLI is only
  // reading the config on your PC, the server-side variables may not be loaded yet, so it only warns.
  if (process.env.EAS_BUILD === 'true' || process.env.APP_ENV === 'production') throw new Error(message);
  console.warn(`warning: ${message}`);
}

export default ({ config }: ConfigContext): ExpoConfig => {
  if (!RELEASE) return config as ExpoConfig;
  checkReleaseApiUrl();
  return {
    ...(config as ExpoConfig),
    ios: {
      ...config.ios,
      infoPlist: {
        ...config.ios?.infoPlist,
        NSAppTransportSecurity: { NSAllowsArbitraryLoads: false },
      },
    },
    android: {
      ...config.android,
      blockedPermissions: [...new Set([...(config.android?.blockedPermissions ?? []), ...UNUSED_ANDROID_PERMISSIONS])],
    },
  } as ExpoConfig;
};
