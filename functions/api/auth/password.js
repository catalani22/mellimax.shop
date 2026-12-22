import { requireUser } from "../_lib/auth.js";
import { authed, handle, readJson } from "../_lib/http.js";
import { dispatchMail, passwordChangedEmail } from "../_lib/mail.js";
import { changePassword } from "../_lib/password.js";
import { requestOrigin } from "../_lib/payments.js";

const change = async (context) => {
  const { request, env } = context;
  const user = await requireUser(env, request);
  const updated = await changePassword(env.DB, env.AUTH_SECRET, request, user, await readJson(request));
  await dispatchMail(context, env, passwordChangedEmail({ to: updated.email, name: updated.name, origin: requestOrigin(request) }));
  return authed(request, env.AUTH_SECRET, updated);
};

export const onRequestPut = handle(change);
export const onRequestPatch = handle(change);
