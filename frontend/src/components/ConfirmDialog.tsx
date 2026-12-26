import { Button } from "./ui/button";
import { Dialog, DialogContent } from "./ui/dialog";

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  message,
  confirmLabel = "Delete",
  confirmBusy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  message: string;
  confirmLabel?: string;
  confirmBusy?: boolean;
  onConfirm: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title}>
        <div className="space-y-5">
          <p className="text-sm text-secondary whitespace-pre-wrap">{message}</p>
          <div className="flex gap-2">
            <Button className="flex-1" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button className="flex-1" variant="danger" disabled={confirmBusy} onClick={onConfirm}>
              {confirmBusy ? "…" : confirmLabel}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
