import {
  ApiError,
  loadUser,
  publicUser,
  requireAddress,
  requireBirthDate,
  requireCpf,
  requirePhone,
  requireUser,
} from "../_lib/auth.js";
import { handle, json, readJson, textField } from "../_lib/http.js";

const save = async ({ request, env }) => {
  const user = await requireUser(env, request);
  const body = await readJson(request);
  const sets = [];
  const values = [];

  if ("name" in body) {
    sets.push("name = ?");
    values.push(textField(body.name, { min: 2, max: 120, label: "Informe seu nome completo." }));
  }
  if ("phone" in body) {
    sets.push("phone = ?");
    values.push(requirePhone(body.phone));
  }
  if ("birth_date" in body) {
    sets.push("birth_date = ?");
    values.push(requireBirthDate(body.birth_date));
  }
  if ("cpf" in body) {
    const cpf = body.cpf == null || body.cpf === "" ? "" : requireCpf(body.cpf);
    if (cpf && cpf !== (user.cpf ?? "")) {
      const taken = await env.DB.prepare("SELECT 1 AS taken FROM users WHERE cpf = ? AND id <> ?").bind(cpf, user.id).first();
      if (taken) throw new ApiError(409, "Este CPF já está em uso por outra conta.");
    }
    sets.push("cpf = ?");
    values.push(cpf || null);
  }
  if ("address" in body) {
    sets.push("address_json = ?");
    values.push(JSON.stringify(requireAddress(body.address)));
  }
  if (!sets.length) throw new ApiError(400, "Nada para atualizar.");

  await env.DB.prepare(`UPDATE users SET ${sets.join(", ")} WHERE id = ?`)
    .bind(...values, user.id)
    .run();
  return json({ user: publicUser(await loadUser(env.DB, user.id)) });
};

export const onRequestPut = handle(save);
export const onRequestPatch = handle(save);
