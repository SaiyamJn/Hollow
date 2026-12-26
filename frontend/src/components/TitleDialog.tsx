import { useEffect, useState } from "react";
import { Button } from "./ui/button";
import { Dialog, DialogContent } from "./ui/dialog";
import { Input } from "./ui/input";

/** Asks for one title: used to create or rename notebooks, sections and pages. */
export function TitleDialog({
  open,
  onOpenChange,
  heading,
  initial = "",
  submitLabel,
  busy,
  error,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  heading: string;
  initial?: string;
  submitLabel: string;
  busy: boolean;
  error: unknown;
  onSubmit: (title: string) => void;
}) {
  const [title, setTitle] = useState(initial);
  useEffect(() => {
    if (open) setTitle(initial);
  }, [open, initial]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={heading}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (title.trim() && !busy) onSubmit(title.trim());
          }}
        >
          <Input autoFocus placeholder="Title" aria-label="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
          {!!error && (
            <p className="text-sm text-danger">
              {(error as any).response?.data?.error ?? "That didn't save. Try again."}
            </p>
          )}
          <Button type="submit" variant="accent" className="w-full" disabled={!title.trim() || busy}>
            {busy ? "Saving…" : submitLabel}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
