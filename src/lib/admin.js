export class AdminError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export async function adminApi(path, { method = "GET", body } = {}) {
  let response;
  try {
    response = await fetch(`/api/admin${path}`, {
      method,
      credentials: "same-origin",
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new AdminError(0, "Sem conexão com o servidor. Verifique a internet e tente novamente.");
  }
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) throw new AdminError(response.status, data?.error ?? "Não foi possível concluir. Tente novamente.");
  return data;
}

export const adminLogin = (token) => adminApi("/login", { method: "POST", body: { token } });
export const adminLogout = () => adminApi("/logout", { method: "POST", body: {} });
export const adminKpis = () => adminApi("/kpis");
export const adminOrders = ({ status = "", method = "", q = "" } = {}) =>
  adminApi(`/orders?${new URLSearchParams({ ...(status && { status }), ...(method && { method }), ...(q && { q }) })}`);
export const adminPay = (id) => adminApi(`/orders/${id}/pay`, { method: "POST", body: {} });
export const adminCancel = (id) => adminApi(`/orders/${id}/cancel`, { method: "POST", body: {} });
export const adminShip = (id, payload) => adminApi(`/orders/${id}/ship`, { method: "POST", body: payload });
export const adminTickets = () => adminApi("/tickets");
export const adminReply = (id, payload) => adminApi(`/tickets/${id}/reply`, { method: "POST", body: payload });

export const adminClosing = (month) => adminApi(`/fechamento?${new URLSearchParams({ mes: month })}`);

export async function adminDownload(path, filename) {
  let response;
  try {
    response = await fetch(`/api/admin${path}`, { credentials: "same-origin" });
  } catch {
    throw new AdminError(0, "Sem conexão com o servidor. Verifique a internet e tente novamente.");
  }
  if (!response.ok) {
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    throw new AdminError(response.status, data?.error ?? "Não foi possível baixar o arquivo. Tente novamente.");
  }
  const url = URL.createObjectURL(await response.blob());
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export const adminRefund = (id) => adminApi(`/orders/${id}/refund`, { method: "POST", body: {} });
export const adminDeliver = (id) => adminApi(`/orders/${id}/deliver`, { method: "POST", body: {} });

export const adminBlog = () => adminApi("/blog");
export const adminGeneratePost = () => adminApi("/blog", { method: "POST", body: {} });
export const adminPostStatus = (id, status) => adminApi(`/blog/${id}/status`, { method: "POST", body: { status } });
export const adminIndexNow = () => adminApi("/indexnow", { method: "POST", body: {} });
export const adminReviews = () => adminApi("/reviews");
export const adminReviewsPaused = (paused) => adminApi("/reviews", { method: "POST", body: { paused } });
export const adminReviewStatus = (id, status) => adminApi(`/reviews/${id}/status`, { method: "POST", body: { status } });
