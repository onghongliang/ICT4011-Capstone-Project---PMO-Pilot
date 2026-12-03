import { Router } from "express";
import * as Escalations from "../controllers/escalations.controller.js";
import { PMO_ROLES, requireRole } from "../middleware/requireRole.js";

// Visibility (Project Lead + PMO/admin) is decided in the service.
const router = Router();
router.get("/", Escalations.list);
router.post("/sweep", requireRole(...PMO_ROLES), Escalations.sweep);
router.post("/:id/acknowledge", Escalations.acknowledge);
export default router;
