import { INPUT } from "../lib/formStyles";

export const NO_PREFERENCE = "Sem preferência / enviar aleatório";
export const CHOICE_REQUIRED_MESSAGE = "Escreva a cor e/ou modelo desejado, ou toque em Sem preferência / enviar aleatório.";

// Observação do produto. Em produto sem seletor que vem em várias cores ou modelos, a observação vira obrigatória
// e ganha um atalho de 1 clique, para a exigência nunca travar a compra.
export default function ProductNote({ value, onChange, required = false, invalid = false }) {
  const missing = required && !value.trim();
  return (
    <div className="mt-5" data-note-required={required ? "true" : undefined}>
      <label className="block" htmlFor="product-note">
        <span className="text-xs font-semibold text-azul-logo">{required ? "Observação sobre o produto (obrigatório)" : "Observação sobre o produto (opcional)"}</span>
        {required && (
          <span id="product-note-hint" className="mt-0.5 block text-xs text-azul-logo">
            Escreva a cor e/ou modelo desejado
          </span>
        )}
        <input
          id="product-note"
          name="productNote"
          maxLength={80}
          autoComplete="off"
          placeholder={required ? "Ex.: na cor azul" : "Cor, tamanho ou preferência"}
          value={value}
          required={required}
          aria-required={required ? "true" : undefined}
          aria-invalid={invalid ? "true" : undefined}
          aria-describedby={required ? "product-note-hint" : undefined}
          onChange={(event) => onChange(event.target.value)}
          className={`${INPUT} mt-1`}
        />
      </label>
      {missing && (
        <button type="button" id="product-note-random" onClick={() => onChange(NO_PREFERENCE)} className="mt-2 rounded-lg bg-amarelo/20 px-3 py-2 text-xs font-bold text-azul-marinho transition hover:bg-amarelo/40">
          Sem preferência / enviar aleatório
        </button>
      )}
    </div>
  );
}
