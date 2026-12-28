import { useEffect, useId, useRef, useState } from "react";
interface ConfirmProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  variant?: "danger" | "primary";
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}
export function Confirm({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  variant = "danger",
  onConfirm,
  onCancel,
}: ConfirmProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (open) {
      setError(undefined);
      dialog.current?.showModal();
    } else dialog.current?.close();
  }, [open]);
  async function submit() {
    if (busy) return;
    setBusy(true);
    setError(undefined);
    try {
      await onConfirm();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "The action failed. Please retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby={id + "-title"}
      aria-describedby={id + "-message"}
      className="panel confirm-dialog"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <h2 id={id + "-title"}>{title}</h2>
      <p id={id + "-message"}>{message}</p>
      {error && (
        <div role="alert" className="notice">
          {error}
        </div>
      )}
      <div className="toolbar">
        <button
          autoFocus
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </button>
        <button
          disabled={busy}
          className={variant}
          onClick={submit}
        >
          {busy ? "Working…" : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
