import AuthForm from "./AuthForm";
import { STORE } from "../lib/store";
import Modal from "./Modal";

export default function AuthModal({ open, onClose, onDone }) {
  return (
    <Modal open={open} onClose={onClose} labelledBy="auth-modal-title">
      <h2 id="auth-modal-title" className="pr-10 text-xl font-black leading-tight text-azul-marinho">
        Entre para ganhar desconto Genius
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-azul-logo">
        Com uma conta, o seu link de indicação acumula cupons de 10%, 15% e 20% para as suas compras, vinculados ao seu CPF.
      </p>
      <div className="mt-4">
        <AuthForm onDone={onDone} />
      </div>
      <p className="mt-4 text-xs leading-relaxed text-azul-logo">
        Seus dados são usados apenas para entregas, pedidos e o programa Genius. Dúvidas? Escreva para{" "}
        <a href={`mailto:${STORE.supportEmail}`} className="font-semibold text-azul-vibrante hover:underline">
          {STORE.supportEmail}
        </a>
        .
      </p>
    </Modal>
  );
}
