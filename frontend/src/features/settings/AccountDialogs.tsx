import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, FormError, PasswordInput } from "@/components/ui/Field";
import { plural } from "@/features/library/actions";
import { updateAccount } from "@/lib/api";
import { useSubmit } from "@/lib/hooks";
import { keys, queryClient } from "@/lib/query";
import { useAuth, useUser } from "@/stores/auth";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const Footer = ({ busy, action, cancel }: { busy: boolean; action: string; cancel: () => void }) => (
  <div className="flex justify-end gap-2 pt-1">
    <Button variant="ghost" onClick={cancel}>
      Cancel
    </Button>
    <Button type="submit" variant="primary" busy={busy}>
      {action}
    </Button>
  </div>
);

export const ProfileDialog = ({ open, onOpenChange }: Props) => (
  <Dialog open={open} onOpenChange={onOpenChange} title="Profile">
    <ProfileForm close={() => onOpenChange(false)} />
  </Dialog>
);

function ProfileForm({ close }: { close: () => void }) {
  const user = useUser();
  const [form, setForm] = useState({ name: user.name, username: user.username, email: user.email });
  const bind = (key: keyof typeof form) => ({
    value: form[key],
    required: true,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: e.target.value }),
  });
  const { busy, error, onSubmit } = useSubmit(async () => {
    const changed = (Object.keys(form) as (keyof typeof form)[]).some((k) => form[k].trim() !== user[k]);
    if (changed) useAuth.getState().setUser((await updateAccount(form)).user);
    close();
  });
  return (
    <form onSubmit={onSubmit} className="space-y-4 pb-1">
      <FormError>{error}</FormError>
      <Field label="Name">{(p) => <input {...p} {...bind("name")} maxLength={80} autoComplete="name" />}</Field>
      <Field label="Username" hint="Letters, numbers and underscores. You can sign in with it.">
        {(p) => (
          <input
            {...p}
            {...bind("username")}
            minLength={3}
            maxLength={32}
            autoCapitalize="none"
            spellCheck={false}
            autoComplete="username"
          />
        )}
      </Field>
      <Field label="Email">{(p) => <input {...p} {...bind("email")} type="email" autoComplete="email" />}</Field>
      <Footer busy={busy} action="Save" cancel={close} />
    </form>
  );
}

export const PasswordDialog = ({ open, onOpenChange }: Props) => (
  <Dialog open={open} onOpenChange={onOpenChange} title="Change password" description="Your other devices are signed out.">
    <PasswordForm close={() => onOpenChange(false)} />
  </Dialog>
);

function PasswordForm({ close }: { close: () => void }) {
  const user = useUser();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const { busy, error, onSubmit } = useSubmit(async () => {
    const { revoked } = await updateAccount({ currentPassword: current, newPassword: next });
    void queryClient.invalidateQueries({ queryKey: keys.sessions });
    toast("Password changed", {
      description: revoked ? `${plural(revoked, "other device was", "other devices were")} signed out.` : undefined,
    });
    close();
  });
  return (
    <form onSubmit={onSubmit} className="space-y-4 pb-1">
      <FormError>{error}</FormError>
      {/* Tells password managers which account this is. */}
      <input hidden readOnly value={user.username} autoComplete="username" />
      <Field label="Current password">
        {(p) => (
          <PasswordInput
            {...p}
            required
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            autoComplete="current-password"
          />
        )}
      </Field>
      <Field label="New password" hint="At least 8 characters.">
        {(p) => (
          <PasswordInput
            {...p}
            required
            minLength={8}
            maxLength={200}
            value={next}
            onChange={(e) => setNext(e.target.value)}
            autoComplete="new-password"
          />
        )}
      </Field>
      <Footer busy={busy} action="Change password" cancel={close} />
    </form>
  );
}
