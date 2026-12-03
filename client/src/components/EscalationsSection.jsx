import { formatSlot } from "../utils/format.js";

const TYPE_LABELS = {
  decline_unresolved: "Unresolved critical decline",
  no_slot_before_deadline: "No slot before deadline",
  response_missing: "Mandatory response missing",
  request_overdue: "Meeting request overdue",
};

const SEVERITY_STYLES = {
  high: "bg-red-100 text-red-700",
  medium: "bg-amber-100 text-amber-700",
};

function timeAgo(date) {
  const minutes = Math.round((Date.now() - new Date(date)) / 60000);
  if (minutes < 60) return `${Math.max(minutes, 1)} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
}

// Problems the system escalated to the Project Lead and PMO because it
// couldn't resolve them itself. They close on their own once fixed;
// acknowledging just takes one off the badge.
export function EscalationsSection({ escalations, busyId, onAcknowledge, onCheckNow }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-slate-800">Escalations ({escalations.length})</h2>
        {onCheckNow && (
          <button
            type="button"
            onClick={onCheckNow}
            disabled={busyId === "escalation-check"}
            className="text-xs font-medium text-brand hover:underline disabled:opacity-50"
          >
            {busyId === "escalation-check" ? "Checking…" : "Check now"}
          </button>
        )}
      </div>
      {escalations.length === 0 && <p className="text-sm text-slate-500">Nothing needs escalating.</p>}
      {escalations.map((e) => (
        <div
          key={e.id}
          className={`rounded-lg border bg-surface p-4 shadow-sm ${
            e.status === "open" && e.severity === "high" ? "border-red-300" : "border-slate-200"
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-medium text-slate-800">{TYPE_LABELS[e.type] ?? e.type}</p>
              <p className="text-xs text-slate-500">
                Raised {timeAgo(e.created_at)}
                {e.sub_project_name && ` · ${e.sub_project_name}`}
                {e.event_start_time && ` · meeting ${formatSlot(e.event_start_time)}`}
              </p>
            </div>
            <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${SEVERITY_STYLES[e.severity]}`}>
              {e.severity}
            </span>
          </div>
          <p className="mt-2 text-sm text-slate-700">{e.message.slice(e.message.indexOf(":") + 1).trim()}</p>
          <div className="mt-3 flex items-center gap-3">
            {e.status === "open" ? (
              <button
                type="button"
                disabled={busyId === e.id}
                onClick={() => onAcknowledge(e.id)}
                className="rounded border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Acknowledge
              </button>
            ) : (
              <span className="text-xs text-slate-500">
                Acknowledged{e.acknowledged_by_name && ` by ${e.acknowledged_by_name}`} · closes automatically once resolved
              </span>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}
