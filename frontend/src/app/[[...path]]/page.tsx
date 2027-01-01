import { notFound } from "next/navigation";
import { App } from "@/features/App";
import { matchRoute } from "@/lib/routes";

/** Every signed-in screen. lib/routes.ts lists the addresses. */
export default async function Page({ params }: PageProps<"/[[...path]]">) {
  const { path = [] } = await params;
  if (!matchRoute(`/${path.join("/")}`)) notFound();
  return <App />;
}
