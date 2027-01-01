import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import "@/app/fonts.css";
import "@/app/globals.css";
import "./native.css";
import { Providers } from "@/app/providers";
import { App, screens } from "@/features/App";
import { SignIn, SignUp } from "@/features/outside/forms";
import { Outside } from "@/features/outside/Outside";
import { Guard } from "@/features/shell/Crash";
import { matchRoute } from "@/lib/routes";
import { themeScript, useTheme } from "@/lib/theme";
import { boot, on, post } from "./bridge";
import { clearOffline, openOffline } from "./offline";
import type { Insets } from "./protocol";
import { Server } from "./Server";
import { sendUnsent } from "./unsent";

// The start of Hollow inside the phone app. `npm run build:app` packs it, and
// everything it needs, into one page for the app to show (mobile/src).

const root = document.documentElement;

// ── Looks ──

new Function("localStorage", themeScript)(localStorage);
useTheme.setState({ dark: root.classList.contains("dark") });
// Sizes are in rem, so everything grows together.
root.style.fontSize = `${16 * Math.min(Math.max(boot.fontScale, 0.85), 1.3)}px`;

function paint() {
  const color = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content;
  post({ type: "paint", dark: useTheme.getState().dark, color });
}
paint();
useTheme.subscribe((now, before) => now.dark !== before.dark && paint());

function fit({ top, bottom, keyboard }: Insets) {
  root.style.setProperty("--inset-top", `${top}px`);
  root.style.setProperty("--inset-bottom", `${bottom}px`);
  root.toggleAttribute("data-keyboard", keyboard);
}
fit(boot.insets);
on("insets", ({ insets }) => fit(insets));

// ── The back button ──

on("back", () => {
  // Whatever is open closes first, like with Escape on a computer.
  const escape = new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true });
  if ((document.activeElement ?? document.body).dispatchEvent(escape)) history.back();
});

// ── Screens ──

function Root() {
  const path = usePathname();
  const search = useSearchParams();
  const next = search.get("next") ?? undefined;
  useEffect(() => void requestAnimationFrame(() => requestAnimationFrame(() => post({ type: "ready" }))), []);
  if (path !== "/login" && path !== "/register") return <App />;
  return (
    <Outside>
      <Server />
      {path === "/register" ? <SignUp next={next} /> : <SignIn next={next} ended={search.has("ended")} />}
    </Outside>
  );
}

async function start() {
  if (boot.session.token) await openOffline();
  else clearOffline();
  const route = matchRoute(location.pathname);
  if (route) await screens[route.screen].load();
  createRoot(document.getElementById("root")!).render(
    <Providers>
      <Guard>
        <Root />
      </Guard>
    </Providers>,
  );
  if (boot.session.token) sendUnsent();
}
void start();
