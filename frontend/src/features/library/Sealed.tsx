"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Field, PasswordInput } from "@/components/ui/Field";
import { errorText, unlock, type Lockable } from "@/lib/api";
import { useUnlock } from "@/stores/unlock";
import { MarkScene } from "@/three/later";

const POSE: [number, number] = [0.16, -0.36];

/** A locked notebook or section: the light is out until the password is right. */
export function Sealed({ kind, item, note }: { kind: Lockable; item: { id: string; title: string }; note?: string }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!password) return setError("Enter the password.");
    setBusy(true);
    try {
      await unlock(kind, item.id, password);
      setOpen(true);
      // Let the light come on before the content takes over.
      const pause = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 520;
      setTimeout(() => useUnlock.getState().remember(item.id, password), pause);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-xs animate-rise flex-col items-center text-center">
      <div className="relative h-56 w-full sm:h-64">
        <MarkScene fill={0} power={open ? 1 : 0} pulse={open ? 1 : 0} pose={POSE} />
      </div>
      <h1 className="text-xl">{item.title} is locked</h1>
      <p className="mt-1.5 text-sm text-pretty text-ink-2">
        {note ?? "Its pages are encrypted. They open with the password, and only on this device."}
      </p>
      <form onSubmit={submit} className="mt-6 w-full space-y-3 text-left" noValidate>
        <Field label="Password" error={error}>
          {(props) => (
            <PasswordInput
              {...props}
              autoFocus
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setError("");
              }}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" busy={busy} className="w-full">
          Open
        </Button>
      </form>
    </div>
  );
}
