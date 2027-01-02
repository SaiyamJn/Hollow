import path from "node:path";
import type { NextConfig } from "next";
import { version } from "./package.json";

// Where the API runs when nothing in front of Next routes /api and /socket.io
// (local development). In production Nginx does that.
const api = process.env.API_ORIGIN ?? "http://localhost:4000";
const dev = process.env.NODE_ENV === "development";

// An API on another origin has to be allowed explicitly.
const publicApi = process.env.NEXT_PUBLIC_API_URL?.startsWith("http") ? new URL(process.env.NEXT_PUBLIC_API_URL).origin : "";

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https: http:",
  "media-src 'self' blob: https: http:",
  "font-src 'self' data:",
  `connect-src 'self' ws: wss: ${publicApi}`.trim(),
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join("; ");

const config: NextConfig = {
  output: "standalone",
  // Fixed when it is built, for all pages alike.
  env: { NEXT_PUBLIC_VERSION: version, SITE_URL: process.env.SITE_URL ?? "" },
  outputFileTracingRoot: path.join(__dirname),
  turbopack: { root: path.join(__dirname) },
  poweredByHeader: false,
  devIndicators: { position: "bottom-right" },
  reactStrictMode: true,
  // Socket.io's address ends in a slash, and a WebSocket can't follow a redirect.
  skipTrailingSlashRedirect: true,
  async redirects() {
    // Notebooks had a map once.
    return [{ source: "/notebooks/:id/graph", destination: "/notebooks/:id", permanent: true }];
  },
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${api}/:path*` },
      { source: "/socket.io/", destination: `${api}/socket.io/` },
    ];
  },
  async headers() {
    return [
      {
        source: "/((?!api/|socket.io).*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      // Give a changed font a new name.
      { source: "/fonts/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
};

export default config;
