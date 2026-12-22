import { requireSecret } from "../_lib/auth.js";
import { authed, handle, readJson } from "../_lib/http.js";
import { dispatchMail, passwordChangedEmail } from "../_lib/mail.js";
import { resetPasswordWithToken } from "../_lib/password.js";
import { requestOrigin } from "../_lib/payments.js";

export const onRequestPost = handle(async (context) => {
  const { request, env } = context;
  const secret = requireSecret(env);
  const body = await readJson(request);
  const user = await resetPasswordWithToken(env.DB, secret, request, { token: body.token, password: body.password });
  await dispatchMail(context, env, passwordChangedEmail({ to: user.email, name: user.name, origin: requestOrigin(request), reset: true }));
  return authed(request, secret, user);
});
