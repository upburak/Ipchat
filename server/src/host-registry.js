// PC klasörleri (tasarım 2026-12-09 §12): bağlı ajanlar. Ajan nesnesi { request(event, payload) -> Promise<yanıt> } sunar;
// gerçek ajan soket üzerinden (sockets/agent.js), testlerde sahte bir nesne.
const agents = new Map(); // sahip kullanıcı id -> ajan

export class HostError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const setAgent = (userId, agent) => agents.set(userId, agent);
export const removeAgent = (userId, agent) => {
  if (agents.get(userId) === agent) agents.delete(userId); // yeni ajan eskinin yerine geçtiyse silme
};
export const isHostOnline = (userId) => agents.has(userId);

export async function hostRequest(userId, event, payload) {
  const agent = agents.get(userId);
  if (!agent) throw new HostError(503, 'PC şu an çevrimdışı');
  try {
    return await agent.request(event, payload);
  } catch (err) {
    if (err instanceof HostError) throw err;
    throw new HostError(502, 'PC yanıt vermedi. Biraz sonra tekrar dene.');
  }
}
