const { version, versionCode } = require("./appVersion");

// The server the app starts with. It can be changed on the sign-in screen. Set
// EXPO_PUBLIC_API_URL in .env, or in eas.json for builds made by EAS.
const apiUrl = (process.env.EXPO_PUBLIC_API_URL || "http://203.192.206.63/api").trim().replace(/\/+$/, "");
if (!/^https?:\/\/[^/]+/.test(apiUrl))
  throw new Error(`EXPO_PUBLIC_API_URL has to start with http:// or https://, not "${apiUrl}"`);

/** @type {import('expo/config').ExpoConfig} */
const config = {
  name: "Hollow",
  slug: "hollow",
  owner: "saiyamjn",
  version,
  orientation: "portrait",
  icon: "./assets/icon.png",
  scheme: "hollow",
  userInterfaceStyle: "automatic",
  newArchEnabled: true,
  ios: {
    supportsTablet: true,
    bundleIdentifier: "com.hollow.notes",
    buildNumber: String(versionCode),
    config: { usesNonExemptEncryption: false },
    infoPlist: {
      // A Hollow at home is often reached over plain http://.
      NSAppTransportSecurity: { NSAllowsArbitraryLoads: true },
    },
  },
  android: {
    package: "com.hollow.notes",
    versionCode,
    adaptiveIcon: {
      backgroundColor: "#0b0e11",
      foregroundImage: "./assets/adaptive-icon.png",
      monochromeImage: "./assets/adaptive-icon-mono.png",
    },
    edgeToEdgeEnabled: true,
    predictiveBackGestureEnabled: false,
    // Notes don't belong in Google's backup, and the sign-in can't be restored from it.
    allowBackup: false,
    permissions: [
      "android.permission.POST_NOTIFICATIONS",
      "android.permission.SCHEDULE_EXACT_ALARM",
      "android.permission.USE_EXACT_ALARM",
      "android.permission.VIBRATE",
      "android.permission.RECEIVE_BOOT_COMPLETED",
    ],
    // In every Expo app unless left out. Hollow has no use for them.
    blockedPermissions: [
      "android.permission.SYSTEM_ALERT_WINDOW",
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
    ],
  },
  // The page colours the navigation bar.
  androidNavigationBar: { enforceContrast: false },
  plugins: [
    "expo-secure-store",
    "expo-background-task",
    [
      "expo-splash-screen",
      {
        image: "./assets/splash-icon.png",
        imageWidth: 180,
        backgroundColor: "#e3e5e6",
        dark: { image: "./assets/splash-icon.png", backgroundColor: "#17181a" },
      },
    ],
    ["expo-notifications", { icon: "./assets/notification-icon.png", color: "#0cb879", defaultChannel: "reminders" }],
    "./plugins/withHollowAndroid",
  ],
  extra: {
    apiUrl,
    eas: { projectId: "6e1ac3c1-8713-453d-8d2a-888553fa49f4" },
  },
};

module.exports = { expo: config };
