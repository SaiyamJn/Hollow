"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/Button";
import { Field, FormError, PasswordInput } from "@/components/ui/Field";
import { adminSignIn, fetchHealth, register, signIn } from "@/lib/api";
import { useSubmit } from "@/lib/hooks";
import { keys } from "@/lib/query";
import { startSession } from "@/lib/session";
import type { User } from "@/lib/types";
import { useAdmin } from "@/stores/admin";
import { Door, textLink, walkIn } from "./Outside";

/** False once the server says that it doesn't take new accounts. */
export const useSignUpOpen = () => useQuery({ queryKey: keys.health, queryFn: fetchHealth }).data?.registration !== false;

const withNext = (path: string, next?: string) => (next ? `${path}?next=${encodeURIComponent(next)}` : path);

async function enter({ token, user }: { token: string; user: User }, next?: string) {
  await walkIn();
  startSession(token, user, next);
  // The form stays as it is until the next page has taken over.
  await new Promise(() => undefined);
}

export function SignIn({ next, ended }: { next?: string; ended: boolean }) {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const open = useSignUpOpen();
  const { busy, error, onSubmit } = useSubmit(async () => enter(await signIn(login.trim(), password), next));
  return (
    <Door
      title="Welcome back"
      sub={ended ? "You were signed out. Sign in to pick up where you were." : "Sign in to your notes."}
      footer={
        open && (
          <>
            New here?{" "}
            <Link href={withNext("/register", next)} className={textLink}>
              Create an account
            </Link>
          </>
        )
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <FormError>{error}</FormError>
        <Field label="Email or username">
          {(p) => (
            <input
              {...p}
              required
              autoFocus
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={login}
              onChange={(e) => setLogin(e.target.value)}
            />
          )}
        </Field>
        <Field label="Password">
          {(p) => (
            <PasswordInput
              {...p}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" size="lg" busy={busy} className="mt-2 w-full">
          Sign in
        </Button>
        <details className="text-sm text-ink-3">
          <summary className="w-fit list-none rounded-[6px] transition-colors hover:text-ink [&::-webkit-details-marker]:hidden">
            Forgot your password?
          </summary>
          <p className="mt-2 text-pretty">
            Ask whoever runs this server. They can set a new one for you, and your notes stay as they are. If that is you, use the{" "}
            <Link href="/admin/login" className={textLink}>
              admin page
            </Link>
            .
          </p>
        </details>
      </form>
    </Door>
  );
}

export function SignUp({ next }: { next?: string }) {
  const open = useSignUpOpen();
  const [form, setForm] = useState({ name: "", username: "", email: "", password: "" });
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const { busy, error, onSubmit } = useSubmit(async () => enter(await register(form), next));
  const have = (
    <>
      Have an account?{" "}
      <Link href={withNext("/login", next)} className={textLink}>
        Sign in
      </Link>
    </>
  );
  if (!open)
    return (
      <Door title="Sign-up is closed" sub="This server doesn’t take new accounts. Whoever runs it can let you in." footer={have}>
        {null}
      </Door>
    );
  return (
    <Door title="Make some space" sub="An account keeps your notes together on every device." footer={have}>
      <form onSubmit={onSubmit} className="space-y-4">
        <FormError>{error}</FormError>
        <Field label="Name">
          {(p) => (
            <input
              {...p}
              required
              autoFocus
              maxLength={80}
              autoComplete="name"
              value={form.name}
              onChange={(e) => set({ name: e.target.value })}
            />
          )}
        </Field>
        <Field label="Username" hint="Letters, numbers and underscores.">
          {(p) => (
            <input
              {...p}
              required
              minLength={3}
              maxLength={32}
              pattern="[A-Za-z0-9_]+"
              title="Letters, numbers and underscores"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={form.username}
              onChange={(e) => set({ username: e.target.value })}
            />
          )}
        </Field>
        <Field label="Email">
          {(p) => (
            <input
              {...p}
              required
              type="email"
              autoComplete="email"
              value={form.email}
              onChange={(e) => set({ email: e.target.value })}
            />
          )}
        </Field>
        <Field label="Password" hint="At least 8 characters.">
          {(p) => (
            <PasswordInput
              {...p}
              required
              minLength={8}
              maxLength={200}
              autoComplete="new-password"
              value={form.password}
              onChange={(e) => set({ password: e.target.value })}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" size="lg" busy={busy} className="mt-2 w-full">
          Create account
        </Button>
      </form>
    </Door>
  );
}

export function AdminSignIn() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  useEffect(() => {
    if (useAdmin.getState().token) router.replace("/admin");
  }, [router]);
  const { busy, error, onSubmit } = useSubmit(async () => {
    const admin = await adminSignIn(email, password);
    useAdmin.getState().signIn(admin.token, admin.email);
    router.push("/admin");
  });
  return (
    <Door
      title="Admin"
      sub="For whoever runs this server. The email and password are in its settings file."
      footer={
        <Link href="/login" className={textLink}>
          Sign in to Hollow instead
        </Link>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <FormError>
          {error === "Admin access is not configured"
            ? "This server has no admin yet. Set ADMIN_EMAIL and ADMIN_PASSWORD (8 characters or more) in its .env file, then start it again."
            : error}
        </FormError>
        <Field label="Email">
          {(p) => (
            <input
              {...p}
              required
              autoFocus
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          )}
        </Field>
        <Field label="Password">
          {(p) => (
            <PasswordInput
              {...p}
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" size="lg" busy={busy} className="mt-2 w-full">
          Sign in
        </Button>
      </form>
    </Door>
  );
}
