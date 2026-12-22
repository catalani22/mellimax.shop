import { ApiError } from "../_lib/auth.js";
import { buildClosing } from "../_lib/closing.js";
import { handle, json } from "../_lib/http.js";
import { zipStore } from "../_lib/zip.js";

export const onRequestGet = handle(async ({ request, env }) => {
  const params = new URL(request.url).searchParams;
  const format = params.get("formato") ?? "";
  if (format && format !== "zip") throw new ApiError(400, "Formato inválido.");
  const closing = await buildClosing(env.DB, params.get("mes") ?? "");
  if (format !== "zip") {
    const { files, ...summary } = closing;
    return json({ closing: summary });
  }
  return new Response(zipStore(closing.files), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="fechamento-${closing.month}.zip"`,
      "Cache-Control": "no-store",
    },
  });
});
