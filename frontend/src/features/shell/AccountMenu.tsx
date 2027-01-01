"use client";

import clsx from "clsx";
import { ChevronsUpDown, LogOut, Moon, Settings, Sun, Trash2 } from "lucide-react";
import { Menu } from "@/components/ui/Menu";
import { go } from "@/lib/nav";
import { signOut } from "@/lib/signOut";
import { useTheme } from "@/lib/theme";
import { useUser } from "@/stores/auth";

export const initial = (name: string) => [...name.trim()][0]?.toUpperCase() ?? "?";

/** Who is signed in, shown in the shape of the mark's frame. */
export function Avatar({ name, size = 28 }: { name: string; size?: number }) {
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, fontSize: size * 0.42 }}
      className="grid shrink-0 place-items-center rounded-[28%] bg-ink font-medium text-opening"
    >
      {initial(name)}
    </span>
  );
}

/** `small` is the one in the bar of phones, which have no sidebar. */
export function AccountMenu({ active, small }: { active?: boolean; small?: boolean }) {
  const user = useUser();
  const { dark, setMode } = useTheme();
  return (
    <div className={small ? "lg:hidden" : "p-3 pt-2"}>
      <Menu
        align={small ? "end" : "start"}
        side={small ? "bottom" : "top"}
        label="Account"
        items={[
          { label: "Settings", icon: <Settings />, onSelect: () => go("/settings") },
          { label: "Recycle bin", icon: <Trash2 />, onSelect: () => go("/recycle-bin") },
          {
            label: dark ? "Light theme" : "Dark theme",
            icon: dark ? <Sun /> : <Moon />,
            onSelect: () => setMode(dark ? "light" : "dark"),
          },
          "line",
          { label: "Sign out", icon: <LogOut />, onSelect: () => void signOut() },
        ]}
        trigger={
          small ? (
            <button type="button" aria-label="Account" className="grid size-10 place-items-center">
              <Avatar name={user.name} size={26} />
            </button>
          ) : (
            <button
              type="button"
              className={clsx(
                "flex w-full items-center gap-2.5 rounded-control p-1.5 text-left transition-colors hover:bg-well data-[state=open]:bg-well-strong",
                active && "bg-well-strong",
              )}
            >
              <Avatar name={user.name} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.8438rem] leading-tight font-medium">{user.name}</span>
                <span className="block truncate text-xs leading-tight text-ink-3">@{user.username}</span>
              </span>
              <ChevronsUpDown size={14} className="mr-1 text-ink-3" />
            </button>
          )
        }
      />
    </div>
  );
}
