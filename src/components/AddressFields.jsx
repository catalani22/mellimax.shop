import { useState } from "react";
import { UFS, lookupCep } from "../lib/address";
import { formatCep } from "../lib/documents";
import { ERROR, INPUT, LABEL, SELECT } from "../lib/formStyles";

function Field({ label, className = "", error = "", children }) {
  return (
    <label className={`block ${className}`}>
      <span className={LABEL}>{label}</span>
      {children}
      {error && <span className={`${ERROR} mt-1 block text-xs`}>{error}</span>}
    </label>
  );
}

export default function AddressFields({ address, onChange, disabled = false, errors = {} }) {
  const [status, setStatus] = useState("idle");
  const [message, setMessage] = useState("");
  const set = (key) => (event) => onChange({ ...address, [key]: event.target.value });
  const invalid = (key) => ({ "aria-invalid": errors[key] ? true : undefined });

  const lookup = async () => {
    const cep = address.cep.replace(/\D/g, "");
    if (cep.length !== 8) return;
    setStatus("busy");
    setMessage("");
    try {
      onChange({ ...address, ...(await lookupCep(cep)) });
      setStatus("idle");
    } catch (error) {
      setStatus("error");
      setMessage(error.message);
    }
  };

  return (
    <fieldset disabled={disabled} className="grid grid-cols-1 gap-4 sm:grid-cols-12">
      <legend className="sr-only">Endereço de entrega</legend>
      <Field label="CEP" className="sm:col-span-4" error={errors.cep}>
        <input
          name="cep"
          {...invalid("cep")}
          inputMode="numeric"
          autoComplete="postal-code"
          placeholder="00000-000"
          maxLength={9}
          value={address.cep}
          onChange={(event) => onChange({ ...address, cep: formatCep(event.target.value) })}
          onBlur={lookup}
          className={INPUT}
        />
      </Field>
      <Field label="Rua ou avenida" className="sm:col-span-8" error={errors.street}>
        <input name="street" autoComplete="address-line1" maxLength={200} value={address.street} onChange={set("street")} {...invalid("street")} className={INPUT} />
      </Field>
      <Field label="Número" className="sm:col-span-4" error={errors.number}>
        <input name="number" inputMode="numeric" maxLength={20} placeholder="Sem número" value={address.number} onChange={set("number")} {...invalid("number")} className={INPUT} />
      </Field>
      <Field label="Complemento" className="sm:col-span-8" error={errors.complement}>
        <input
          name="complement"
          autoComplete="address-line2"
          maxLength={120}
          placeholder="apto, bloco, casa (opcional)"
          value={address.complement}
          onChange={set("complement")}
          className={INPUT}
        />
      </Field>
      <Field label="Bairro" className="sm:col-span-5" error={errors.neighborhood}>
        <input name="neighborhood" maxLength={120} value={address.neighborhood} onChange={set("neighborhood")} {...invalid("neighborhood")} className={INPUT} />
      </Field>
      <Field label="Cidade" className="sm:col-span-5" error={errors.city}>
        <input name="city" maxLength={120} value={address.city} onChange={set("city")} {...invalid("city")} className={INPUT} />
      </Field>
      <Field label="Estado (UF)" className="sm:col-span-2" error={errors.state}>
        <select name="state" value={address.state} onChange={set("state")} {...invalid("state")} className={SELECT}>
          <option value="">UF</option>
          {UFS.map((uf) => (
            <option key={uf} value={uf}>
              {uf}
            </option>
          ))}
        </select>
      </Field>
      <p role="status" aria-live="polite" className={`text-xs sm:col-span-12 ${status === "error" ? "font-semibold text-red-600" : "text-gray-500"}`}>
        {status === "busy" ? "Buscando endereço pelo CEP…" : message}
      </p>
    </fieldset>
  );
}
