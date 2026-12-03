import { api, qs, unwrap } from "./http.js";

// { canView, escalations } — canView is false for everyone but the Project
// Lead and PMO/admin, whose list is then empty.
export async function listEscalations(organizationId) {
  const data = unwrap(await api.get(`/api/escalations${qs({ organization_id: organizationId })}`));
  return { canView: Boolean(data.can_view), escalations: data.escalations };
}

export async function acknowledgeEscalation(id) {
  return unwrap(await api.post(`/api/escalations/${id}/acknowledge`)).escalation;
}

// Runs the escalation check now (PMO/admin) instead of waiting for the next run.
export async function runEscalationCheck() {
  return unwrap(await api.post("/api/escalations/sweep"));
}
