"use client";

import clsx from "clsx";
import { AlertDialog } from "radix-ui";
import { useState, type FormEvent } from "react";
import { create } from "zustand";
import { errorText } from "@/lib/api";
import { Button } from "./Button";
import { Dialog, frame, overlay, surface } from "./Dialog";
import { Field, PasswordInput } from "./Field";

// One-off questions, asked from anywhere with `confirm({...})` or `askText({...})`.

interface ConfirmOptions {
  title: string;
  /** What happens, or what would be lost. */
  description: string;
  action: string;
  danger?: boolean;
}

interface TextOptions {
  title: string;
  description?: string;
  label: string;
  action: string;
  initial?: string;
  placeholder?: string;
  /** Hides what is typed. Set `repeat` to ask for a new password twice. */
  password?: "current" | "new";
  /** Runs before closing. Throwing keeps the dialog open and shows why. */
  submit?: (value: string) => Promise<unknown>;
}

type Question =
  | ({ kind: "confirm"; resolve: (ok: boolean) => void } & ConfirmOptions)
  | ({ kind: "text"; resolve: (value: string | null) => void } & TextOptions);

const useQuestion = create<{ question: Question | null; open: boolean }>()(() => ({ question: null, open: false }));

/** Resolves to true when confirmed. */
export const confirm = (options: ConfirmOptions) =>
  new Promise<boolean>((resolve) => useQuestion.setState({ question: { kind: "confirm", resolve, ...options }, open: true }));

/** Resolves to what was typed, or null when cancelled. */
export const askText = (options: TextOptions) =>
  new Promise<string | null>((resolve) =>
    useQuestion.setState({ question: { kind: "text", resolve, ...options }, open: true })
  );

const close = () => useQuestion.setState({ open: false });

/** Mounted once, near the root. */
export function Questions() {
  const { question, open } = useQuestion();
  if (!question) return null;
  const cancel = (next: boolean) => {
    if (next) return;
    if (question.kind === "confirm") question.resolve(false);
    else question.resolve(null);
    close();
  };
  return question.kind === "confirm" ? (
    <AlertDialog.Root open={open} onOpenChange={cancel}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className={overlay} />
        <div className={frame}>
          <AlertDialog.Content className={clsx(surface, "sm:max-w-[400px]")}>
            <div className="p-5">
              <AlertDialog.Title className="text-[1.0625rem] leading-snug">{question.title}</AlertDialog.Title>
              <AlertDialog.Description className="mt-1.5 text-sm text-pretty text-ink-2">
                {question.description}
              </AlertDialog.Description>
              <div className="mt-5 flex justify-end gap-2 max-sm:*:h-11 max-sm:*:flex-1">
                <AlertDialog.Cancel asChild>
                  <Button>Cancel</Button>
                </AlertDialog.Cancel>
                <AlertDialog.Action asChild onClick={() => question.resolve(true)}>
                  <Button variant={question.danger ? "danger" : "primary"}>{question.action}</Button>
                </AlertDialog.Action>
              </div>
            </div>
          </AlertDialog.Content>
        </div>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  ) : (
    <Dialog open={open} onOpenChange={cancel} title={question.title} description={question.description}>
      <TextQuestion key={question.title + (question.initial ?? "")} question={question} />
    </Dialog>
  );
}

function TextQuestion({ question }: { question: Extract<Question, { kind: "text" }> }) {
  const [value, setValue] = useState(question.initial ?? "");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const isNew = question.password === "new";

  async function submit(e: FormEvent) {
    e.preventDefault();
    const text = question.password ? value : value.trim();
    if (!text) return setError(question.password ? "Enter the password." : "Give it a name.");
    if (isNew && text.length < 8) return setError("Use at least 8 characters.");
    if (isNew && text !== again) return setError("The two passwords don't match.");
    setBusy(true);
    try {
      await question.submit?.(text);
      question.resolve(text);
      close();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const common = { autoFocus: true, value, onFocus: (e: React.FocusEvent<HTMLInputElement>) => e.target.select() };
  return (
    <form onSubmit={submit} className="space-y-4 pb-1" noValidate>
      <Field label={question.label} error={error}>
        {(props) =>
          question.password ? (
            <PasswordInput
              {...props}
              {...common}
              autoComplete={isNew ? "new-password" : "current-password"}
              onChange={(e) => (setValue(e.target.value), setError(""))}
            />
          ) : (
            <input
              {...props}
              {...common}
              maxLength={300}
              autoComplete="off"
              placeholder={question.placeholder}
              onChange={(e) => (setValue(e.target.value), setError(""))}
            />
          )
        }
      </Field>
      {isNew && (
        <Field label="Type it again">
          {(props) => (
            <PasswordInput
              {...props}
              autoComplete="new-password"
              value={again}
              onChange={(e) => (setAgain(e.target.value), setError(""))}
            />
          )}
        </Field>
      )}
      <div className="flex justify-end gap-2 pt-1">
        <Button
          variant="ghost"
          onClick={() => {
            question.resolve(null);
            close();
          }}
        >
          Cancel
        </Button>
        <Button type="submit" variant="primary" busy={busy}>
          {question.action}
        </Button>
      </div>
    </form>
  );
}
