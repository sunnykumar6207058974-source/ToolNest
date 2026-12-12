import { randomUUID } from "node:crypto";
import { HttpError, normalizeEmail } from "../utils/validation.js";

export function createInterestController(db) {
  return async function registerInterest(req, res) {
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "VALIDATION_ERROR", "Please complete the interest form.");
    const email = normalizeEmail(body.email);
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "VALIDATION_ERROR", "Enter a valid email address.");
    if (!["shop", "creator", "agency", "other"].includes(body.useCase) || !["recipes", "brand-kits", "team-library", "automation"].includes(body.feature)) throw new HttpError(400, "VALIDATION_ERROR", "Choose a use case and a feature.");
    if (body.consent !== true) throw new HttpError(400, "VALIDATION_ERROR", "Please agree to be contacted about Pro early access.");
    await db.prepare("INSERT INTO pro_interest (id, email, use_case, requested_feature, consent_version, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(email) DO NOTHING")
      .run(randomUUID(), email, body.useCase, body.feature, "pro-early-access-v1", new Date().toISOString());
    // Same response for new and existing addresses. No public subscriber lookup.
    res.status(202).json({ accepted: true });
  };
}
