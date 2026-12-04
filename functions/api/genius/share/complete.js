import { requireUser } from "../../_lib/auth.js";
import { completeShareFlow, geniusResult, shareSettings, syncGenius } from "../../_lib/genius.js";
import { handle, json, readJson } from "../../_lib/http.js";

export const onRequestPost = handle(async ({ request, env }) => {
  const user = await requireUser(env, request);
  const body = await readJson(request);
  const result = await completeShareFlow(env.DB, user.id, body.ticket, shareSettings(env));
  return json({ counted: result.counted, status: result.status, ...geniusResult(await syncGenius(env.DB, user.id)) });
});
