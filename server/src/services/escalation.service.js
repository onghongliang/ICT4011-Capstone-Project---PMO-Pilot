import { config } from "../config/env.js";
import { sendEmail } from "../integrations/email.js";
import * as Escalations from "../models/escalations.model.js";
import * as Stakeholders from "../models/stakeholders.model.js";
import * as Teams from "../models/teams.model.js";
import * as Users from "../models/users.model.js";
import { isPmo } from "../middleware/requireRole.js";
import { ForbiddenError, NotFoundError } from "../utils/errors.js";

// Escalation: when the system can't resolve a scheduling problem itself, it
// hands it to a person — the Project Lead (in charge of everything) and the
// PMO — rather than letting it slip. Rules:
//   - decline_unresolved: a mandatory attendee's decline left unhandled for
//     too long, or on a meeting that's coming up soon;
//   - no_slot_before_deadline: after a critical decline, no slot exists
//     before the next milestone (raised straight from the disruption handler);
//   - response_missing: a mandatory attendee hasn't responded and the
//     meeting is close;
//   - request_overdue: a stakeholder's meeting request waiting too long.
// Each problem is raised once and resolves itself when it clears.

function when(d) {
  return new Date(d).toLocaleString("en-SG", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: config.displayTimeZone,
  });
}

// Raises an escalation and, if it's new, emails the Project Lead and PMO.
async function raise(escalation) {
  const created = await Escalations.raise(escalation);
  if (created) await notify(created);
  return created;
}

async function notify(escalation) {
  const [leadIds, pmoIds] = await Promise.all([
    Teams.projectLeadIds(escalation.organization_id),
    Users.pmoStakeholderIds(escalation.organization_id),
  ]);
  const contacts = await Stakeholders.findContacts([...new Set([...leadIds, ...pmoIds])]);
  for (const c of contacts.filter((c) => c.email)) {
    try {
      await sendEmail({
        to: c.email,
        subject: `[PMO Pilot] Escalation (${escalation.severity}): ${escalation.message.split(":")[0]}`,
        text: `${escalation.message}\n\nOpen PMO Pilot → Notifications to act on it.`,
      });
    } catch (err) {
      console.error(`Escalation email to ${c.email} failed:`, err.message);
    }
  }
}

// From the disruption handler: a critical decline with no slot before the
// milestone deadline (or none at all in the search window).
export function escalateNoSlot({ decline, attendeeId, declinerName, deadline }) {
  const where = deadline
    ? `before the next milestone deadline (${new Date(deadline).toLocaleDateString("en-SG", { timeZone: config.displayTimeZone })})`
    : "in the next two weeks";
  return raise({
    organizationId: decline.organization_id,
    type: "no_slot_before_deadline",
    severity: "high",
    calendarEventId: decline.id,
    attendeeId,
    subProjectId: decline.sub_project_id,
    message: `No slot ${where}: ${declinerName} declined "${decline.title ?? "a meeting"}" and there is no time ${where} when every mandatory attendee is free. A decision is needed (move the deadline, change attendees, or proceed without them).`,
  });
}

// The periodic check: raise anything newly over a threshold, then close
// whatever has cleared. Returns counts.
export async function runSweep() {
  const t = config.escalation;
  const [declines, responses, requests] = await Promise.all([
    Escalations.unresolvedCriticalDeclines({ afterHours: t.declineUnresolvedHours, urgentHours: t.urgentMeetingHours }),
    Escalations.missingMandatoryResponses({ withinHours: t.missingResponseHours }),
    Escalations.overdueRequests({ afterHours: t.requestOverdueHours }),
  ]);

  const raised = [];
  for (const d of declines) {
    raised.push(
      await raise({
        organizationId: d.organization_id,
        type: "decline_unresolved",
        severity: "high",
        calendarEventId: d.calendar_event_id,
        attendeeId: d.attendee_id,
        subProjectId: d.sub_project_id,
        message: `Unresolved critical decline: ${d.full_name} (mandatory) declined "${d.title}" on ${when(d.start_time)} ("${d.decline_reason}") and it hasn't been rescheduled.`,
      })
    );
  }
  for (const r of responses) {
    raised.push(
      await raise({
        organizationId: r.organization_id,
        type: "response_missing",
        severity: "medium",
        calendarEventId: r.calendar_event_id,
        attendeeId: r.attendee_id,
        subProjectId: r.sub_project_id,
        message: `No response from a mandatory attendee: ${r.full_name} hasn't accepted or declined "${r.title}", which starts ${when(r.start_time)}.`,
      })
    );
  }
  for (const q of requests) {
    raised.push(
      await raise({
        organizationId: q.organization_id,
        type: "request_overdue",
        severity: "medium",
        meetingRequestId: q.meeting_request_id,
        subProjectId: q.sub_project_id,
        message: `Meeting request waiting: ${q.requested_by_name}'s request "${q.title}" has been pending since ${when(q.created_at)}.`,
      })
    );
  }

  const resolved = await Escalations.resolveCleared();
  return { raised: raised.filter(Boolean).length, resolved };
}

export function startEscalationSweep() {
  const run = () => runSweep().catch((err) => console.error("Escalation sweep failed:", err.message));
  run();
  return setInterval(run, config.escalation.sweepMinutes * 60 * 1000);
}

// Escalations go to PMO/admin and the Project Lead.
export async function canSeeEscalations(user) {
  return isPmo(user) || (Boolean(user.stakeholder_id) && (await Teams.isProjectLead(user.stakeholder_id)));
}

export async function listEscalations({ user, organizationId }) {
  if (!(await canSeeEscalations(user))) return { canView: false, escalations: [] };
  return { canView: true, escalations: await Escalations.listLive(organizationId) };
}

export async function acknowledgeEscalation({ user, id }) {
  if (!(await canSeeEscalations(user))) throw new ForbiddenError();
  const escalation = await Escalations.acknowledge(id, user.stakeholder_id ?? null);
  if (!escalation) throw new NotFoundError("open escalation not found");
  return escalation;
}
