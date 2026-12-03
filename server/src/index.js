import { createApp } from "./app.js";
import { config } from "./config/env.js";
import { registerDisruptionHandlers } from "./services/disruption.service.js";
import { startEscalationSweep } from "./services/escalation.service.js";
import { warmAllowedValuesCache } from "./utils/schemaEnums.js";

// Background work starts with the server: the event-driven rescheduling
// flow, and the periodic escalation check.
registerDisruptionHandlers();
startEscalationSweep();

warmAllowedValuesCache()
  .then(() => console.log("Enum validation cache warmed from schema constraints"))
  .catch((err) => console.error("Failed to warm enum validation cache:", err.message));

createApp().listen(config.port, () => {
  console.log(`PMO Pilot server running on http://localhost:${config.port}`);
});
