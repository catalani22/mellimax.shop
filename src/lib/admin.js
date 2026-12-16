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
