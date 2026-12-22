import { requireEmail, requireSecret } from "../_lib/auth.js";
import { handle, json, readJson } from "../_lib/http.js";
import { dispatchMail, passwordResetEmail } from "../_lib/mail.js";
import { requestPasswordReset } from "../_lib/password.js";
import { requestOrigin } from "../_lib/payments.js";

const MESSAGE = "Se existir uma conta com este e-mail, enviaremos o link para criar uma nova senha. Confira também a caixa de spam.";

export const onRequestPost = handle(async (context) => {
  const { request, env } = context;
  const secret = requireSecret(env);
  const email = requireEmail((await readJson(request)).email);
  const reset = await requestPasswordReset(env.DB, secret, request, email);
  if (reset) await dispatchMail(context, env, passwordResetEmail({ to: email, name: reset.name, origin: requestOrigin(request), token: reset.token }));
  return json({ ok: true, message: MESSAGE });
});
