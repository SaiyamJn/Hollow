import Constants from "expo-constants";
import { File, Paths } from "expo-file-system";
import * as Haptics from "expo-haptics";
import * as NavigationBar from "expo-navigation-bar";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect, useRef, useState } from "react";
import {
  AppState,
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  PixelRatio,
  Platform,
  useColorScheme,
} from "react-native";
import { initialWindowMetrics, SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import type { Boot, Insets, ToApp, ToPage } from "../frontend/src/native/protocol";
import { html } from "./src/interface.json";
import { remind, setDue, settings, snoozeTask, takeTapped, whenTapped } from "./src/reminders";
import { api, device, findServer, origin } from "./src/server";
import { dropUnsent, load, pageEntries, PLACE, read, SERVER, session, set, setSession, setUnsent, unsent } from "./src/storage";

// Hollow on a phone is the same interface as on the web, packed into the app so
// that it also opens without a connection (frontend/src/native). This is the
// shell around it: what only the phone can do.

void SplashScreen.preventAutoHideAsync();
SplashScreen.setOptions({ fade: true, duration: 200 });

const FRAME = { light: "#dcf0e5", dark: "#0a0f0e" };
/** Coming back sooner than this continues on the screen that was open. */
const A_WHILE = 60 * 60_000;

export default function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <Hollow />
    </SafeAreaProvider>
  );
}

function useKeyboard() {
  const [up, setUp] = useState(false);
  useEffect(() => {
    const when = Platform.OS === "ios" ? "Will" : "Did";
    const listeners = [
      Keyboard.addListener(`keyboard${when}Show`, () => setUp(true)),
      Keyboard.addListener(`keyboard${when}Hide`, () => setUp(false)),
    ];
    return () => listeners.forEach((listener) => listener.remove());
  }, []);
  return up;
}

function Hollow() {
  const { top, bottom } = useSafeAreaInsets();
  const keyboard = useKeyboard();
  const insets: Insets = { top, bottom: keyboard ? 0 : bottom, keyboard };
  const latest = useRef(insets);
  latest.current = insets;

  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const [look, setLook] = useState<{ dark: boolean; color: string }>();
  const { dark, color } = look ?? { dark: scheme === "dark", color: FRAME[scheme] };

  const web = useRef<WebView>(null);
  const ready = useRef(false);
  const place = useRef("/");
  const [page, setPage] = useState<{ id: number; source: { html: string; baseUrl: string } }>();

  const tell = (message: ToPage) => {
    if (ready.current) web.current?.injectJavaScript(`window.hollowReceive(${JSON.stringify(message)});true`);
  };

  /** Show the page from its very beginning. */
  async function open(path: string) {
    place.current = path;
    const boot: Boot = {
      api: api(),
      session: session(),
      stored: pageEntries(),
      device: device(),
      version: Constants.expoConfig?.version ?? "",
      path,
      insets: latest.current,
      fontScale: PixelRatio.getFontScale(),
      reminders: await settings(),
      unsent: unsent(),
    };
    // A "<" could end the script this is written into, and the page has to stay plain ASCII (scripts/build-app.mjs).
    const text = JSON.stringify(boot).replace(/[<\x7f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
    const script = `window.hollowBoot=${text}`;
    ready.current = false;
    setPage((before) => ({
      id: (before?.id ?? 0) + 1,
      source: { html: html.replace("/*boot*/", () => script), baseUrl: `${origin()}/` },
    }));
  }

  useEffect(() => {
    void load().then(() => {
      const last = read(PLACE, { path: "/", left: 0 });
      return open(Date.now() - last.left < A_WHILE ? last.path : "/");
    });
    const late = setTimeout(() => SplashScreen.hide(), 8000);
    return () => clearTimeout(late);
  }, []);

  useEffect(() => tell({ type: "insets", insets }), [top, bottom, keyboard]);

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(color);
    if (Platform.OS === "android") NavigationBar.setStyle(dark ? "dark" : "light");
  }, [dark, color]);

  const showTapped = () => {
    const taskId = ready.current && takeTapped();
    if (taskId) tell({ type: "reminder", taskId });
  };

  useEffect(() => {
    whenTapped(showTapped);
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      tell({ type: "back" });
      return ready.current;
    });
    const state = AppState.addEventListener("change", async (now) => {
      if (now === "background") void set(PLACE, JSON.stringify({ path: place.current, left: Date.now() }));
      if (now !== "active") return;
      // Meanwhile a task may have been completed from its notification, or the phone's settings changed.
      tell({ type: "reminders", reminders: await settings() });
      if (unsent().length) tell({ type: "unsent", requests: unsent() });
    });
    return () => {
      back.remove();
      state.remove();
    };
  }, []);

  /** What changes here changes at once, so that messages count in the order they come. */
  async function hear(message: ToApp) {
    switch (message.type) {
      case "ready":
        ready.current = true;
        SplashScreen.hide();
        tell({ type: "insets", insets: latest.current });
        return showTapped();
      case "at":
        place.current = message.path;
        return;
      case "session":
        void setSession(message.session);
        // What still waits to be sent belongs to the account.
        if (!message.session.user) void setUnsent([]);
        if (!message.session.token) await setDue([]);
        return;
      case "store":
        return set(message.key, message.value);
      case "restart":
        return open(message.path);
      case "exit":
        return BackHandler.exitApp();
      case "paint":
        return setLook({ dark: message.dark, color: message.color });
      case "open":
        return follow(message.url);
      case "share": {
        const file = new File(Paths.cache, message.name);
        file.create({ overwrite: true });
        file.write(message.text);
        return Sharing.shareAsync(file.uri, { mimeType: message.mime, dialogTitle: message.name });
      }
      case "print":
        return Print.printAsync({ html: message.html });
      case "tick":
        return Haptics.selectionAsync();
      case "due":
        return setDue(message.tasks);
      case "snooze":
        return snoozeTask(message.task);
      case "remind":
        await remind(message.on);
        return tell({ type: "reminders", reminders: await settings() });
      case "server":
        try {
          void set(SERVER, await findServer(message.address));
          return await open("/login");
        } catch (err) {
          return tell({ type: "server", error: (err as Error).message });
        }
      case "sent":
        return dropUnsent(message.request);
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: color }}>
      <StatusBar style={dark ? "light" : "dark"} />
      {page && (
        <WebView
          key={page.id}
          ref={web}
          source={page.source}
          originWhitelist={["*"]}
          style={{ flex: 1, backgroundColor: color }}
          onMessage={({ nativeEvent }) => {
            hear(JSON.parse(nativeEvent.data)).catch((err) => console.warn("Hollow", err));
          }}
          // The page never leads anywhere else. Links open in the browser.
          onShouldStartLoadWithRequest={({ url }) => {
            if (url === page.source.baseUrl || url.startsWith("about:")) return true;
            void follow(url);
            return false;
          }}
          setSupportMultipleWindows={false}
          // The phone stopped the page to save memory.
          onRenderProcessGone={() => void open(place.current)}
          onContentProcessDidTerminate={() => void open(place.current)}
          // The page follows the phone's text size itself.
          textZoom={100}
          setBuiltInZoomControls={false}
          overScrollMode="never"
          bounces={false}
          automaticallyAdjustContentInsets={false}
          contentInsetAdjustmentBehavior="never"
          hideKeyboardAccessoryView
          keyboardDisplayRequiresUserAction={false}
          allowsInlineMediaPlayback
          allowsFullscreenVideo
          allowsLinkPreview={false}
          webviewDebuggingEnabled={__DEV__}
        />
      )}
    </KeyboardAvoidingView>
  );
}

async function follow(url: string) {
  if (/^(https?|mailto|tel):/i.test(url)) await Linking.openURL(url);
}
