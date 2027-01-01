import { Ellipsis } from "lucide-react";
import type { ReactNode } from "react";
import { buttonClass, IconButton } from "@/components/ui/Button";
import { Link } from "@/components/ui/Link";
import { Menu } from "@/components/ui/Menu";
import { Empty, Failed, Rows } from "@/components/ui/States";
import { Screen } from "@/features/shell/Screen";
import { useRoute } from "@/lib/nav";
import type { Notebook } from "@/lib/types";
import { useUnlock } from "@/stores/unlock";
import { notebookMenu, notebookSealed, useNotebooks } from "./actions";
import { Sealed } from "./Sealed";

export const library = [{ label: "Notebooks", href: "/notebooks" }];

export function NotebookActions({ notebook }: { notebook: Notebook }) {
  const passwords = useUnlock((s) => s.passwords);
  return (
    <Menu
      label={`Actions for ${notebook.title}`}
      items={notebookMenu(notebook, passwords)}
      trigger={
        <IconButton label="More">
          <Ellipsis />
        </IconButton>
      }
    />
  );
}

/** Shows the notebook in the address once it is loaded and open. */
export function NotebookGate({ children }: { children: (notebook: Notebook) => ReactNode }) {
  const { notebookId } = useRoute();
  const { data: notebooks, error, refetch } = useNotebooks();
  const passwords = useUnlock((s) => s.passwords);
  const notebook = notebooks?.find((nb) => nb.id === notebookId);

  if (!notebook)
    return (
      <Screen title="Notebook" crumbs={library} width="narrow">
        {notebooks ? (
          <Empty
            title="This notebook isn’t here"
            action={
              <Link href="/recycle-bin" className={buttonClass()}>
                Look in the recycle bin
              </Link>
            }
          >
            It may have been deleted, or it belongs to another account.
          </Empty>
        ) : error ? (
          <Failed error={error} what="this notebook" retry={() => void refetch()} />
        ) : (
          <Rows count={6} className="mt-4 h-12" />
        )}
      </Screen>
    );
  if (notebookSealed(notebook, passwords))
    return (
      <Screen title={notebook.title} crumbs={library} width="narrow" actions={<NotebookActions notebook={notebook} />}>
        <Sealed key={notebook.id} kind="notebooks" item={notebook} />
      </Screen>
    );
  return children(notebook);
}
