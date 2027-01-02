// Packs the interface into one page for the phone app, which has to work
// without a connection. Run it after changing anything in src/, before building
// the app (the build scripts in mobile/ do so themselves).

import { readdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import tailwind from "@tailwindcss/postcss";
import { build } from "esbuild";
import postcss from "postcss";

const root = fileURLToPath(new URL("..", import.meta.url));
const native = join(root, "src/native");
const target = join(root, "../mobile/src/interface.json");

/** Modules that work differently in the phone app. */
const ownModules = (await readdir(join(native, "lib"))).map((file) => basename(file, ".ts"));

const hollow = {
  name: "hollow",
  setup({ onLoad, onResolve }) {
    onLoad({ filter: new RegExp(`[\\\\/]src[\\\\/]lib[\\\\/](${ownModules.join("|")})\\.ts$`) }, async ({ path }) => ({
      contents: await readFile(join(native, "lib", basename(path)), "utf8"),
      resolveDir: join(native, "lib"),
      loader: "ts",
    }));
    onLoad({ filter: /[\\/]src[\\/].*\.css$/ }, async ({ path }) => {
      const { css } = await postcss([tailwind({ base: root })]).process(await readFile(path, "utf8"), { from: path });
      return { contents: css, loader: "css" };
    });
    onResolve({ filter: /^\/fonts\// }, ({ path }) => ({ path: join(root, "public", path) }));
    // The editor brings 5 MB of emoji names in two dozen languages. Hollow's editor is in English.
    onResolve({ filter: /^\.\/[a-z-]+-.{8}\.js$/ }, ({ path, importer }) =>
      importer.endsWith("emoji-data.js") && !path.startsWith("./en-") ? { path, namespace: "left-out" } : undefined,
    );
    onLoad({ filter: /./, namespace: "left-out" }, () => ({ contents: "" }));
  },
};

const { outputFiles } = await build({
  absWorkingDir: root,
  entryPoints: [join(native, "main.tsx")],
  inject: [join(native, "browser.ts")],
  alias: Object.fromEntries(
    ["dynamic", "error", "link", "navigation"].map((name) => [`next/${name}`, join(native, "next", name)]),
  ),
  plugins: [hollow],
  define: { "process.env.NODE_ENV": '"production"' },
  loader: { ".woff2": "dataurl" },
  bundle: true,
  minify: true,
  write: false,
  outdir: "out",
  format: "iife",
  jsx: "automatic",
  legalComments: "none",
  // What the styles need too. Older phones are told so below.
  target: ["chrome111", "safari16.4"],
});
const output = (extension) => outputFiles.find((file) => file.path.endsWith(extension)).text;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="theme-color" content="#dcf0e5">
<title>Hollow</title>
<style>${output(".css")}</style>
</head>
<body>
<div id="root"></div>
<script>/*boot*/</script>
<script>
if (!CSS.supports("color", "color-mix(in oklab, red, red)")) {
  document.getElementById("root").innerHTML = "<p style='font:17px/1.5 sans-serif;padding:20vh 32px'><b>Hollow needs a newer phone system</b><br><br>On Android, update &ldquo;Android System WebView&rdquo; and Chrome in the Play Store. On an iPhone, update to iOS 16.4 or later.</p>";
  window.ReactNativeWebView.postMessage('{"type":"ready"}');
}
</script>
<script>${output(".js")
  .replace(/<\/(script)/gi, "<\\/$1")
  .replaceAll("<!--", "<\\!--")
  // One other character, and the phone needs twice the memory for the whole page.
  .replace(/[^\x00-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`)}</script>
</body>
</html>
`;

if (/[^\x00-\x7e]/.test(html)) throw new Error("The page has to be plain ASCII");
await writeFile(target, JSON.stringify({ html }));
console.log(`The interface for the phone app is ready: ${(html.length / 1e6).toFixed(1)} MB`);
