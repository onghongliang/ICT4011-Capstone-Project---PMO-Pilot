import { acknowledgeEscalation, listEscalations, runSweep } from "../services/escalation.service.js";
import { requireUuid } from "../utils/validation.js";

// GET /api/escalations?organization_id=... — live escalations for the
// Project Lead and PMO/admin; can_view is false (and the list empty) for
// everyone else, so the client knows whether to show the section.
export async function list(req, res) {
  requireUuid(req.query.organization_id, "organization_id query parameter is required");
  const { canView, escalations } = await listEscalations({ user: req.user, organizationId: req.query.organization_id });
  res.json({ status: "ok", can_view: canView, escalations });
}

// POST /api/escalations/:id/acknowledge — "seen, I'm on it": clears it from
// the badge; it still closes itself once the problem is resolved.
export async function acknowledge(req, res) {
  requireUuid(req.params.id, "invalid escalation id");
  res.json({ status: "ok", escalation: await acknowledgeEscalation({ user: req.user, id: req.params.id }) });
}

// POST /api/escalations/sweep (PMO/admin) — runs the escalation check now
// instead of waiting for the next scheduled run.
export async function sweep(req, res) {
  res.json({ status: "ok", ...(await runSweep()) });
}
