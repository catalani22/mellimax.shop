import { useEffect } from "react";

export default function Toast({ toast, onClose, ms = 4000 }) {
  const id = toast?.id ?? 0;

  useEffect(() => {
    if (!id) return;
    const timer = setTimeout(onClose, ms);
    return () => clearTimeout(timer);
  }, [id, onClose, ms]);

  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="toast-in fixed inset-x-4 bottom-6 z-50 mx-auto w-fit max-w-md rounded-xl bg-azul-marinho px-5 py-3 text-center text-sm font-semibold text-white shadow-lg"
    >
      {toast.message}
    </div>
  );
}
