import { Outside } from "@/features/outside/Outside";

export default function Layout({ children }: LayoutProps<"/">) {
  return <Outside>{children}</Outside>;
}
