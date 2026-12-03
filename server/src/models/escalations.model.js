import { one, rows } from "../db/pool.js";

// --- the escalations themselves ----------------------------------------------

// Raises an escalation unless the same problem is already live. Returns the
// new row, or null when it already existed.
export function raise(e) {
  return one(
    `INSERT INTO escalations
       (organization_id, type, severity, calendar_event_id, attendee_id, meeting_request_id, sub_project_id, message)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (type, (COALESCE(attendee_id, meeting_request_id))) WHERE status IN ('open', 'acknowledged')
     DO NOTHING
     RETURNING *`,
    [
      e.organizationId,
      e.type,
      e.severity,
      e.calendarEventId ?? null,
      e.attendeeId ?? null,
      e.meetingRequestId ?? null,
      e.subProjectId ?? null,
      e.message,
    ]
  );
}

// Live (open + acknowledged) escalations, newest first.
export function listLive(organizationId) {
  return rows(
    `SELECT e.*, ce.title AS event_title, ce.start_time AS event_start_time,
            sp.name AS sub_project_name, ack.full_name AS acknowledged_by_name
     FROM escalations e
     LEFT JOIN calendar_events ce ON ce.id = e.calendar_event_id
     LEFT JOIN sub_projects sp ON sp.id = e.sub_project_id
     LEFT JOIN stakeholders ack ON ack.id = e.acknowledged_by_stakeholder_id
     WHERE e.organization_id = $1 AND e.status IN ('open', 'acknowledged')
     ORDER BY e.status = 'open' DESC, e.severity = 'high' DESC, e.created_at DESC`,
    [organizationId]
  );
}

export function acknowledge(id, stakeholderId) {
  return one(
    `UPDATE escalations SET status = 'acknowledged', acknowledged_at = now(), acknowledged_by_stakeholder_id = $2
     WHERE id = $1 AND status = 'open' RETURNING *`,
    [id, stakeholderId]
  );
}

// Closes live escalations whose problem has gone away. Returns how many.
export async function resolveCleared() {
  const result = await rows(
    `UPDATE escalations e SET status = 'resolved', resolved_at = now()
     WHERE e.status IN ('open', 'acknowledged') AND (
       (e.type IN ('decline_unresolved', 'no_slot_before_deadline') AND NOT EXISTS (
          SELECT 1 FROM calendar_event_attendees cea JOIN calendar_events ce ON ce.id = cea.calendar_event_id
          WHERE cea.id = e.attendee_id AND cea.response_status = 'declined' AND cea.decline_resolved_at IS NULL
            AND ce.status = 'scheduled' AND ce.end_time > now()))
       OR (e.type = 'response_missing' AND NOT EXISTS (
          SELECT 1 FROM calendar_event_attendees cea JOIN calendar_events ce ON ce.id = cea.calendar_event_id
          WHERE cea.id = e.attendee_id AND cea.response_status = 'needs_action'
            AND ce.status = 'scheduled' AND ce.end_time > now()))
       OR (e.type = 'request_overdue' AND NOT EXISTS (
          SELECT 1 FROM meeting_requests mr WHERE mr.id = e.meeting_request_id AND mr.status = 'pending'))
     )
     RETURNING e.id`
  );
  return result.length;
}

// --- conditions the sweep looks for ------------------------------------------

// Mandatory attendees' declines still unhandled after `afterHours`, or on a
// meeting starting within `urgentHours`.
export function unresolvedCriticalDeclines({ afterHours, urgentHours }) {
  return rows(
    `SELECT cea.id AS attendee_id, ce.id AS calendar_event_id, ce.organization_id, ce.sub_project_id,
            ce.title, ce.start_time, sh.full_name, cea.decline_reason, cea.responded_at
     FROM calendar_event_attendees cea
     JOIN calendar_events ce ON ce.id = cea.calendar_event_id
     JOIN stakeholders sh ON sh.id = cea.stakeholder_id
     WHERE cea.is_mandatory AND cea.response_status = 'declined' AND cea.decline_resolved_at IS NULL
       AND ce.status = 'scheduled' AND ce.end_time > now()
       AND (cea.responded_at < now() - make_interval(hours => $1)
            OR ce.start_time < now() + make_interval(hours => $2))`,
    [afterHours, urgentHours]
  );
}

// Mandatory attendees who still haven't responded to a meeting starting
// within `withinHours`. The Project Lead is left out: they're invited to
// every meeting and are themselves who escalations go to.
export function missingMandatoryResponses({ withinHours }) {
  return rows(
    `SELECT cea.id AS attendee_id, ce.id AS calendar_event_id, ce.organization_id, ce.sub_project_id,
            ce.title, ce.start_time, sh.full_name
     FROM calendar_event_attendees cea
     JOIN calendar_events ce ON ce.id = cea.calendar_event_id
     JOIN stakeholders sh ON sh.id = cea.stakeholder_id
     WHERE cea.is_mandatory AND cea.response_status = 'needs_action'
       AND ce.status = 'scheduled'
       AND ce.start_time > now() AND ce.start_time < now() + make_interval(hours => $1)
       AND cea.stakeholder_id NOT IN (
         SELECT spr.stakeholder_id FROM sub_project_roles spr JOIN role_types rt ON rt.id = spr.role_type_id
         WHERE rt.code = 'project_lead' AND spr.effective_to IS NULL)`,
    [withinHours]
  );
}

// Meeting requests the PMO hasn't handled within `afterHours`.
export function overdueRequests({ afterHours }) {
  return rows(
    `SELECT mr.id AS meeting_request_id, mr.organization_id, mr.sub_project_id, mr.title, mr.created_at,
            sh.full_name AS requested_by_name
     FROM meeting_requests mr JOIN stakeholders sh ON sh.id = mr.requested_by_stakeholder_id
     WHERE mr.status = 'pending' AND mr.created_at < now() - make_interval(hours => $1)`,
    [afterHours]
  );
}
