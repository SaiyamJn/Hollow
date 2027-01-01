import type { Metadata } from "next";
import { SignIn } from "@/features/outside/forms";

export const metadata: Metadata = { title: "Sign in" };

export default async function Page({ searchParams }: PageProps<"/login">) {
  const { next, ended } = await searchParams;
  return <SignIn next={typeof next === "string" ? next : undefined} ended={ended === "1"} />;
}
