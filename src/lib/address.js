import { onlyDigits } from "./documents";

export const UFS = ["AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA", "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN", "RS", "RO", "RR", "SC", "SP", "SE", "TO"];

export const emptyAddress = () => ({ cep: "", street: "", number: "", complement: "", neighborhood: "", city: "", state: "" });

export const hasAddress = (address) => Object.values(address ?? {}).some((value) => String(value ?? "").trim() !== "");

export const lookupCep = async (cep) => {
  const clean = onlyDigits(cep);
  if (clean.length !== 8) throw new Error("Informe um CEP com 8 números.");
  let response;
  try {
    response = await fetch(`https://viacep.com.br/ws/${clean}/json/`, { headers: { Accept: "application/json" } });
  } catch {
    throw new Error("Não foi possível consultar o CEP. Preencha o endereço manualmente.");
  }
  const data = response.ok ? await response.json().catch(() => null) : null;
  if (!data || data.erro || !data.localidade) throw new Error("CEP não encontrado. Confira o número ou preencha o endereço manualmente.");
  return { street: data.logradouro ?? "", neighborhood: data.bairro ?? "", city: data.localidade ?? "", state: String(data.uf ?? "").toUpperCase() };
};
