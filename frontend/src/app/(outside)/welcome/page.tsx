import type { Metadata } from "next";
import { Landing } from "@/features/outside/Landing";

export const metadata: Metadata = { title: { absolute: "Hollow, room to think" }, alternates: { canonical: "/" } };

export default function Page() {
  return <Landing />;
}
