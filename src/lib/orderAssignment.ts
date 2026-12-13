export type OrderAssignment = { agentId: string; agentName: string; assignedAt: string };
export type OrderAssignments = Record<string, OrderAssignment>;

export function assignManualOrders(
  orders: { id: string; orderNumber: string }[], orderIds: string[],
  current: OrderAssignments, assignment: OrderAssignment,
) {
  const ids = new Set(orderIds);
  const matched = orders.filter(order => ids.has(order.id) && /^MAN-/i.test(order.orderNumber));
  if (matched.length !== ids.size || ids.size === 0) return null;
  return { ...current, ...Object.fromEntries(matched.map(order => [order.id, assignment])) };
}

type Member = { id: string; name: string; active: boolean; role: string };
export function sourceRouter(users: Member[]) {
  function unique(name: string) {
    const found = users.filter(u => u.active && u.role === "agent" &&
      String(u.name).trim().toLowerCase().split(/\s+/)[0] === name);
    return found.length === 1 ? found[0] : undefined;
  }
  const ammar = unique("ammar"), wijdan = unique("wijdan");
  return (source: string, receivedAt: string): OrderAssignment | undefined => {
    if (!ammar || !wijdan || !(Date.parse(receivedAt) >= Date.parse("2026-12-05T00:00:00Z"))) return;
    const key = String(source).trim().toLowerCase();
    const agent = key === "whatsapp" ? ammar : key === "manuel" || key === "manual" ? wijdan : undefined;
    if (agent) return {agentId: agent.id, agentName: agent.name, assignedAt: receivedAt};
  };
}
