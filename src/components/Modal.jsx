import { useDialog } from "../lib/useDialog";

const CLOSE =
  "absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full text-azul-logo transition hover:bg-black/5 focus:outline-none focus-visible:ring-2 focus-visible:ring-azul-vibrante";

export default function Modal({ open, onClose, labelledBy, children }) {
  const ref = useDialog(open, onClose);
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-azul-marinho/60" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className="toast-in relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6"
      >
        <button type="button" onClick={onClose} aria-label="Fechar" className={CLOSE}>
          <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
        {children}
      </div>
    </div>
  );
}
