import type { Metadata } from "next";
import { AdminSignIn } from "@/features/outside/forms";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default function Page() {
  return <AdminSignIn />;
}
