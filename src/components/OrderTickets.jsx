import { useEffect, useState } from "react";
import { formatDateTime } from "../lib/format";
import { ERROR, INPUT, LABEL, PRIMARY } from "../lib/formStyles";
import { createTicket, listTickets } from "../lib/tickets";

const SUBJECTS = ["Onde está meu pedido?", "Troca ou devolução", "Produto com defeito", "Pagamento ou estorno", "Outro assunto"];

export default function OrderTickets({ orderId }) {
  const [state, setState] = useState({ status: "loading", tickets: [], message: "" });
  const [form, setForm] = useState({ subject: SUBJECTS[0], message: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let alive = true;
    listTickets()
      .then((data) => {
        if (alive) setState({ status: "ready", tickets: (data.tickets ?? []).filter((ticket) => ticket.orderId === orderId), message: "" });
      })
      .catch((err) => {
        if (alive) setState({ status: "ready", tickets: [], message: err.message });
      });
    return () => {
      alive = false;
    };
  }, [orderId]);

  const open = state.tickets.filter((ticket) => ticket.status === "open").length;

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = await createTicket({ orderId, subject: form.subject, message: form.message });
      setForm({ subject: SUBJECTS[0], message: "" });
      setNotice(`Chamado #${data.ticket.id} aberto. Respondemos por e-mail e a resposta também aparece aqui.`);
      const fresh = await listTickets();
      setState({ status: "ready", tickets: (fresh.tickets ?? []).filter((ticket) => ticket.orderId === orderId), message: "" });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl bg-white p-5 ring-1 ring-black/5 sm:p-6" aria-labelledby="order-help-title" data-order-tickets>
      <h2 id="order-help-title" className="text-lg font-bold text-azul-marinho">
        Ajuda com este pedido
      </h2>
      {state.status === "loading" && (
        <p className="mt-2 text-sm text-azul-logo" role="status">
          Carregando chamados…
        </p>
      )}
      {state.message && (
        <p className={`${ERROR} mt-2`} role="alert">
          {state.message}
        </p>
      )}
      {state.tickets.length > 0 && (
        <ul className="mt-3 space-y-3">
          {state.tickets.map((ticket) => (
            <li key={ticket.id} data-order-ticket={ticket.id} className="rounded-lg bg-fundo p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-azul-marinho">
                  #{ticket.id} · {ticket.subject}
                </p>
                <span className={`rounded-full px-3 py-1 text-xs font-black uppercase tracking-wide ${ticket.status === "open" ? "bg-amarelo text-azul-marinho" : "bg-selo-verde/10 text-selo-verde"}`}>
                  {ticket.status === "open" ? "Aberto" : "Encerrado"}
                </span>
              </div>
              <p className="mt-1 text-xs text-azul-logo">Enviado em {formatDateTime(ticket.createdAt)}</p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-azul-logo">{ticket.message}</p>
              <p className="mt-3 rounded-lg bg-white p-3 text-sm leading-relaxed text-azul-logo">
                <strong className="font-bold text-azul-marinho">Resposta da loja: </strong>
                {ticket.adminReply || "Ainda sem resposta. Você recebe um e-mail quando respondermos."}
              </p>
            </li>
          ))}
        </ul>
      )}
      {notice && (
        <p className="mt-3 rounded-lg bg-selo-verde/10 px-4 py-3 text-sm font-semibold text-selo-verde" role="status">
          {notice}
        </p>
      )}
      {state.status === "ready" && open === 0 && (
        <form onSubmit={submit} className="mt-4" noValidate>
          <label htmlFor="ticket-subject" className={LABEL}>
            Assunto
          </label>
          <select id="ticket-subject" value={form.subject} onChange={(event) => setForm((current) => ({ ...current, subject: event.target.value }))} className={INPUT}>
            {SUBJECTS.map((subject) => (
              <option key={subject} value={subject}>
                {subject}
              </option>
            ))}
          </select>
          <label htmlFor="ticket-message" className={`${LABEL} mt-3 block`}>
            Mensagem
          </label>
          <textarea
            id="ticket-message"
            rows={4}
            maxLength={2000}
            value={form.message}
            onChange={(event) => setForm((current) => ({ ...current, message: event.target.value }))}
            placeholder="Conte o que aconteceu: número do pedido, produto e o que você precisa."
            className={`${INPUT} mt-1 resize-y`}
          />
          {error && (
            <p className={`${ERROR} mt-2`} role="alert">
              {error}
            </p>
          )}
          <button type="submit" id="ticket-submit" disabled={busy || form.message.trim().length < 10} className={`${PRIMARY} mt-3`}>
            {busy ? "Enviando…" : "Enviar chamado"}
          </button>
          <p className="mt-2 text-xs leading-relaxed text-azul-logo">Nossa equipe responde por e-mail. Se preferir, fale com a gente pelo WhatsApp ou pelo e-mail de suporte.</p>
        </form>
      )}
    </section>
  );
}
