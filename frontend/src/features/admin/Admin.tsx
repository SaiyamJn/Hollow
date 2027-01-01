"use client";

import clsx from "clsx";
import { Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { askText, confirm } from "@/components/ui/ask";
import { Button, buttonClass } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { inputClass } from "@/components/ui/Field";
import { Mark } from "@/components/ui/Mark";
import { Empty, Failed, Rows } from "@/components/ui/States";
import { Avatar } from "@/features/shell/AccountMenu";
import { deleteUser, errorText, fetchAdminStats, setUserPassword } from "@/lib/api";
import { ago, fmt } from "@/lib/dates";
import { useHydrated } from "@/lib/hooks";
import { matches } from "@/lib/match";
import { keys } from "@/lib/query";
import type { AdminStats } from "@/lib/types";
import { useAdmin } from "@/stores/admin";

type Person = AdminStats["users"][number];

const number = new Intl.NumberFormat();
const plural = (n: number, one: string, many = `${one}s`) => `${number.format(n)} ${n === 1 ? one : many}`;
const size = (bytes: number) => {
  if (!bytes) return "0 KB";
  if (bytes < 1e6) return `${Math.ceil(bytes / 1e3)} KB`;
  return bytes < 1e9 ? `${(bytes / 1e6).toFixed(1)} MB` : `${(bytes / 1e9).toFixed(1)} GB`;
};
const lastActive = (p: Person) => (p.lastActive ? ago(p.lastActive) : "never");

const TOTALS: [keyof AdminStats["totals"], string][] = [
  ["users", "Accounts"],
  ["notebooks", "Notebooks"],
  ["sections", "Sections"],
  ["pages", "Pages"],
  ["quickNotes", "Quick notes"],
  ["tasks", "Tasks"],
  ["links", "Links"],
];

/** For whoever runs the server: who has an account, and how much it holds. */
export function Admin() {
  const router = useRouter();
  const ready = useHydrated();
  const { token, email, signOut } = useAdmin();
  useEffect(() => {
    if (ready && !token) router.replace("/admin/login");
  }, [ready, token, router]);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center gap-1 px-4 py-3 sm:px-7">
        <Mark size={22} />
        <p className="ml-1.5 flex-1 text-[1.0625rem] font-medium tracking-[-0.02em]">Admin</p>
        <Link href="/" className={buttonClass("ghost")}>
          Open Hollow
        </Link>
        <Button variant="ghost" onClick={signOut}>
          Sign out
        </Button>
      </header>
      <main className="mx-1.5 mb-1.5 flex-1 rounded-opening bg-opening shadow-carve sm:mx-2.5 sm:mb-2.5">
        <div className="mx-auto max-w-[72rem] px-5 pt-10 pb-20 sm:px-10 sm:pt-14">
          <h1 className="text-[2rem] leading-tight tracking-[-0.035em] sm:text-[2.5rem]">Who lives here</h1>
          <p className="mt-2.5 max-w-[34rem] text-[0.9375rem] leading-relaxed text-pretty text-ink-2">
            {email && <>Signed in as {email}. </>}You see how much each account holds, never what is written in it.
          </p>
          {token && <Accounts />}
        </div>
      </main>
    </div>
  );
}

function Accounts() {
  const { data, error, refetch } = useQuery({ queryKey: keys.adminStats, queryFn: fetchAdminStats });
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  // Stays filled while the dialog fades out.
  const [shown, setShown] = useState<Person>();

  if (error && !data) return <Failed error={error} what="the accounts" retry={() => void refetch()} />;
  if (!data)
    return (
      <div className="mt-12">
        <Rows className="h-14" />
      </div>
    );

  const people = data.users.filter((p) => matches([p.name, p.username, p.email, p.id].join(" "), search));
  const person = data.users.find((p) => p.id === open);
  return (
    <>
      <dl className="mt-10 grid grid-cols-3 gap-x-4 gap-y-6 border-y border-line py-6 sm:grid-cols-4 lg:grid-cols-7">
        {TOTALS.map(([key, label]) => (
          <div key={key} className="flex flex-col-reverse gap-0.5">
            <dt className="text-[0.8125rem] text-ink-3">{label}</dt>
            <dd className="text-2xl font-medium tracking-[-0.03em] tabular">{number.format(data.totals[key])}</dd>
          </div>
        ))}
      </dl>

      {data.users.length > 5 && (
        <label className="relative mt-8 block max-w-sm">
          <span className="sr-only">Find an account</span>
          <Search size={15} aria-hidden className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-3" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Name, username or email"
            className={clsx(inputClass, "pl-9")}
          />
        </label>
      )}

      {data.users.length === 0 ? (
        <Empty title="Nobody yet" className="mt-6">
          The first account appears here as soon as someone signs up.
        </Empty>
      ) : people.length === 0 ? (
        <p className="mt-10 text-sm text-ink-3">No account matches “{search.trim()}”.</p>
      ) : (
        <table className="mt-6 w-full border-collapse text-sm">
          <thead className="max-md:sr-only">
            <tr className="text-left text-[0.8125rem] text-ink-3 [&>th]:pb-2.5 [&>th]:font-normal">
              <th scope="col" className="md:pl-2">
                Account
              </th>
              {["Notebooks", "Pages", "Quick notes", "Tasks done", "Storage"].map((label) => (
                <th key={label} scope="col" className="pl-4 text-right max-md:hidden">
                  {label}
                </th>
              ))}
              <th scope="col" className="pl-4 text-right md:pr-2">
                Last active
              </th>
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr
                key={p.id}
                className="group relative border-t border-line transition-colors hover:bg-well [&>td]:py-3 [&>td]:tabular"
              >
                <td className="w-full max-w-0 md:w-auto md:max-w-72">
                  <div className="flex items-center gap-3 md:pl-2">
                    <Avatar name={p.name} size={34} />
                    <div className="min-w-0">
                      {/* The whole row opens the account. */}
                      <button
                        type="button"
                        onClick={() => (setOpen(p.id), setShown(p))}
                        className="block max-w-full truncate text-left text-[0.9375rem] font-medium after:absolute after:inset-0"
                      >
                        {p.name}
                      </button>
                      <p className="truncate text-[0.8125rem] text-ink-3">
                        <span className="md:hidden">
                          {plural(p.pages, "page")}, {size(p.contentBytes)}
                        </span>
                        <span className="max-md:hidden">{p.email}</span>
                      </p>
                    </div>
                  </div>
                </td>
                <td className="pl-4 text-right max-md:hidden">{number.format(p.notebooks)}</td>
                <td className="pl-4 text-right max-md:hidden">{number.format(p.pages)}</td>
                <td className="pl-4 text-right max-md:hidden">{number.format(p.quickNotes)}</td>
                <td className="pl-4 text-right whitespace-nowrap max-md:hidden">
                  {number.format(p.tasksDone)} <span className="text-ink-3">of {number.format(p.tasks)}</span>
                </td>
                <td className="pl-4 text-right whitespace-nowrap max-md:hidden">{size(p.contentBytes)}</td>
                <td className="pl-4 text-right whitespace-nowrap text-ink-2 md:pr-2">{lastActive(p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Account person={person ?? shown} open={!!person} close={() => setOpen(null)} changed={refetch} />
    </>
  );
}

interface AccountProps {
  person?: Person;
  open: boolean;
  close: () => void;
  changed: () => unknown;
}

function Account({ person: p, open, close, changed }: AccountProps) {
  const [removing, setRemoving] = useState(false);
  if (!p) return null;

  const setPassword = () =>
    askText({
      title: `New password for ${p.name}`,
      description: "It signs them out everywhere. Pass it on yourself, and ask them to change it in Settings.",
      label: "New password",
      password: "new",
      action: "Set password",
      submit: (password) => setUserPassword(p.id, password),
    }).then((done) => done && toast.success(`${p.name} can sign in with the new password`));

  async function remove(p: Person) {
    const held = [plural(p.notebooks, "notebook"), plural(p.pages, "page"), plural(p.tasks, "task")];
    const sure = await confirm({
      title: `Remove ${p.name}?`,
      description: `This deletes their ${held.slice(0, 2).join(", ")} and ${held[2]} for good. It can’t be undone.`,
      action: "Remove account",
      danger: true,
    });
    if (!sure) return;
    setRemoving(true);
    try {
      await deleteUser(p.id);
      await changed();
      toast.success(`${p.name} was removed`);
      close();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setRemoving(false);
    }
  }

  const facts: [string, React.ReactNode][] = [
    ["Username", p.username],
    [
      "Email",
      <a key="mail" href={`mailto:${p.email}`} className="underline decoration-line-strong underline-offset-3">
        {p.email}
      </a>,
    ],
    ["Joined", fmt.dayYear(new Date(p.joinedAt))],
    ["Last active", lastActive(p)],
    ["Notebooks", number.format(p.notebooks)],
    [
      "Sections",
      p.lockedSections ? `${number.format(p.sections)}, ${number.format(p.lockedSections)} locked` : number.format(p.sections),
    ],
    ["Pages", number.format(p.pages)],
    ["Quick notes", number.format(p.quickNotes)],
    ["Tasks", p.tasks ? `${number.format(p.tasks)}, ${number.format(p.tasksDone)} done` : "0"],
    ["Storage", size(p.contentBytes)],
    [
      "Account ID",
      <code key="id" className="text-xs select-all">
        {p.id}
      </code>,
    ],
  ];
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && close()}
      title={p.name}
      footer={
        <>
          <Button variant="danger" busy={removing} onClick={() => void remove(p)} className="mr-auto">
            Remove account
          </Button>
          <Button onClick={() => void setPassword()}>Set a new password</Button>
        </>
      }
    >
      <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-y-2.5 text-sm">
        {facts.map(([term, value]) => (
          <div key={term} className="contents">
            <dt className="text-ink-3">{term}</dt>
            <dd className="break-words tabular">{value}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
