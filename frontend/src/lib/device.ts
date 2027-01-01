import { uuid } from "./uuid";

const DEVICE_KEY = "hollow-device";

/** Describes this browser to the server, so it can be listed and signed out. */
export function device() {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\/|FxiOS\//.test(ua)
        ? "Firefox"
        : /Chrome\/|CriOS\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Browser";
  // iPhones also say "Mac OS X", and iPads pretend to be Macs with a touch screen.
  const iPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const os = iPad
    ? "iPad"
    : /iPhone/.test(ua)
      ? "iPhone"
      : /Android/.test(ua)
        ? "Android"
        : /Windows/.test(ua)
          ? "Windows"
          : /Mac OS X/.test(ua)
            ? "macOS"
            : /Linux/.test(ua)
              ? "Linux"
              : "the web";

  let deviceId = localStorage.getItem(DEVICE_KEY);
  if (!deviceId) {
    deviceId = uuid();
    localStorage.setItem(DEVICE_KEY, deviceId);
  }
  return { deviceName: `${browser} on ${os}`, platform: "web", client: "hollow-web", deviceId };
}
