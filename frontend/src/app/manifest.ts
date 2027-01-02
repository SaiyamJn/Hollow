import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Hollow",
    short_name: "Hollow",
    description: "Notebooks, tasks and a calendar in one quiet place, on a server you own.",
    start_url: "/",
    display: "standalone",
    background_color: "#0a0f0e",
    theme_color: "#0a0f0e",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "New note", url: "/quick-notes?action=new-note" },
      { name: "Tasks", url: "/tasks" },
      { name: "Calendar", url: "/calendar" },
    ],
  };
}
