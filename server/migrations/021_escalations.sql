-- Escalations: problems the system can't resolve on its own, raised to the
-- Project Lead and the PMO (human-in-the-loop). Each is tied to the thing it
-- is about (a declined attendee, a request, a missing response) and closes
-- itself once that problem goes away.
CREATE TABLE escalations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  type TEXT NOT NULL
    CHECK (type IN ('decline_unresolved', 'no_slot_before_deadline', 'response_missing', 'request_overdue')),
  severity TEXT NOT NULL CHECK (severity IN ('high', 'medium')),
  calendar_event_id UUID REFERENCES calendar_events(id) ON DELETE CASCADE,
  attendee_id UUID REFERENCES calendar_event_attendees(id) ON DELETE CASCADE,
  meeting_request_id UUID REFERENCES meeting_requests(id) ON DELETE CASCADE,
  sub_project_id UUID REFERENCES sub_projects(id) ON DELETE SET NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved')),
  acknowledged_by_stakeholder_id UUID REFERENCES stakeholders(id) ON DELETE SET NULL,
  acknowledged_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (attendee_id IS NOT NULL OR meeting_request_id IS NOT NULL)
);

-- One live escalation per problem: the sweep can run repeatedly without
-- raising the same thing twice.
CREATE UNIQUE INDEX uq_escalations_live
  ON escalations (type, COALESCE(attendee_id, meeting_request_id))
  WHERE status IN ('open', 'acknowledged');

CREATE INDEX idx_escalations_organization_status ON escalations (organization_id, status);
