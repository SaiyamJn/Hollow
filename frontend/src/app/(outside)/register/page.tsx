import type { Metadata } from "next";
import { SignUp } from "@/features/outside/forms";

export const metadata: Metadata = { title: "Create an account" };

export default async function Page({ searchParams }: PageProps<"/register">) {
  const { next } = await searchParams;
  return <SignUp next={typeof next === "string" ? next : undefined} />;
}
