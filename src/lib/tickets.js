import { api } from "./auth";

export const listTickets = () => api("/api/tickets");
export const createTicket = (payload) => api("/api/tickets", { method: "POST", body: JSON.stringify(payload) });
