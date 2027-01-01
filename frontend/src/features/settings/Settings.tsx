"use client";

import { Download, KeyRound, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { askText } from "@/components/ui/ask";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Field";
import { Avatar } from "@/features/shell/AccountMenu";
import { Heading, Screen } from "@/features/shell/Screen";
import { deleteAccount, errorText, exportData, fetchHealth } from "@/lib/api";
import { dayKey } from "@/lib/dates";
import { downloadText } from "@/lib/download";
import { useMedia } from "@/lib/hooks";
import { keys } from "@/lib/query";
import { REMINDER_HINT, REMINDER_NOTE, useReminders } from "@/lib/reminders";
import { leaveAccount } from "@/lib/session";
import { useUser } from "@/stores/auth";
import { MarkScene } from "@/three/later";
import { PasswordDialog, ProfileDialog } from "./AccountDialogs";
import { Appearance, FocusColors } from "./Appearance";
import { Devices } from "./Devices";
import { Part } from "./parts";
import { Shortcuts } from "./Shortcuts";


export default function Settings() {
  const hasKeyboard = useMedia("(hover: hover) and (pointer: fine)");
  return (
    <Screen title="Settings" quiet width="wide" className="max-w-[56rem]">
      <Heading>Settings</Heading>
      <Account />
      <Appearance />
      <FocusColors />
      <Reminders />
      {hasKeyboard && <Shortcuts />}
      <Devices />
      <Data />
      <About />
    </Screen>
  );
}

function Account() {
  const user = useUser();
  const [dialog, setDialog] = useState<"profile" | "password" | null>(null);
  const toggle = (name: "profile" | "password") => (open: boolean) => setDialog(open ? name : null);
  return (
    <section aria-label="Account" className="flex flex-wrap items-center gap-x-4 gap-y-5 pb-9">
      <Avatar name={user.name} size={56} />
      <div className="min-w-0 flex-1 basis-52">
        <p className="truncate text-lg leading-snug font-medium tracking-[-0.015em]">{user.name}</p>
        <p className="truncate text-sm text-ink-2">
          @{user.username}, {user.email}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button icon={<Pencil size={15} />} onClick={() => setDialog("profile")}>
          Edit profile
        </Button>
        <Button icon={<KeyRound size={15} />} onClick={() => setDialog("password")}>
          Change password
        </Button>
      </div>
      <ProfileDialog open={dialog === "profile"} onOpenChange={toggle("profile")} />
      <PasswordDialog open={dialog === "password"} onOpenChange={toggle("password")} />
    </section>
  );
}

function Reminders() {
  const { enabled, permission, setEnabled } = useReminders();
  return (
    <Part title="Reminders" hint={REMINDER_HINT}>
      <div className="flex items-start gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-[0.9375rem]">Remind me when a task is due</p>
          <p className="mt-1 text-[0.8125rem] text-pretty text-ink-3">
            {enabled ? REMINDER_NOTE[permission] : "Off. Nothing pops up when a task is due."}
          </p>
        </div>
        <Switch label="Remind me when a task is due" checked={enabled} onChange={(on) => void setEnabled(on)} />
      </div>
      {enabled && permission === "default" && (
        <Button size="sm" className="mt-3" onClick={() => void setEnabled(true)}>
          Allow notifications
        </Button>
      )}
    </Part>
  );
}

function Data() {
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      const data = await exportData();
      await downloadText(`Hollow ${dayKey(new Date())}`, "json", JSON.stringify(data, null, 2), "application/json");
    } catch (err) {
      toast.error(errorText(err));
    }
    setBusy(false);
  }
  async function remove() {
    const password = await askText({
      title: "Delete your account?",
      description:
        "Every notebook, note, task and file in it is erased right away, on all your devices. This can’t be undone, so save a copy first if you might want one.",
      label: "Your password",
      action: "Delete everything",
      password: "current",
      submit: deleteAccount,
    });
    if (password !== null) leaveAccount();
  }
  return (
    <Part title="Your data" hint="It is yours to take along, or to erase.">
      <div className="flex flex-wrap gap-2">
        <Button icon={<Download size={15} />} busy={busy} onClick={() => void save()}>
          Save a copy
        </Button>
        <Button variant="danger" icon={<Trash2 size={15} />} onClick={() => void remove()}>
          Delete account
        </Button>
      </div>
      <p className="mt-3 max-w-[56ch] text-[0.8125rem] text-pretty text-ink-3">
        The copy is one JSON file with your notebooks, notes and tasks. Locked pages are listed without their text, because only
        their password can open them.
      </p>
    </Part>
  );
}

function About() {
  const { data: health, error } = useQuery({ queryKey: keys.health, queryFn: fetchHealth });
  const facts = [
    ["App", process.env.NEXT_PUBLIC_VERSION],
    ["Server", health ? health.version : error ? "Can’t be reached" : "…"],
    ["On disk", "Encrypted with AES-256-GCM"],
  ];
  return (
    <Part title="About">
      <div className="flex flex-wrap items-center gap-x-8 gap-y-5">
        <div className="relative size-28 shrink-0">
          <MarkScene power={0.6} />
        </div>
        <dl className="grid flex-1 basis-60 grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          {facts.map(([term, value]) => (
            <div key={term} className="contents">
              <dt className="text-ink-3">{term}</dt>
              <dd className="tabular">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Part>
  );
}
