import { createProService } from "./routes/proRoutes.js";
import { createInterestController } from "./controllers/interestController.js";
import { createInterestRoutes } from "./routes/interestRoutes.js";
import cookieParser from "cookie-parser";
import cors from "cors";
import { privateFiles } from "./routes/privateFiles.js";
import express from "express";
import helmet from "helmet";
import { createAccountLinks } from "./routes/accountLinks.js";
import { createAuthController } from "./controllers/authController.js";
import { createHealthController } from "./controllers/healthController.js";
import { createHistoryController } from "./controllers/historyController.js";
import { createPresetsController } from "./controllers/presetsController.js";
import { createAttachSessionMiddleware } from "./middleware/auth.js";
import { createCsrfMiddleware } from "./middleware/csrf.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import {
  createApiRateLimiter,
  createAuthRateLimiter,
} from "./middleware/rateLimit.js";
import { createAuthRoutes } from "./routes/authRoutes.js";
import { createHealthRoutes } from "./routes/healthRoutes.js";
import { createHistoryRoutes } from "./routes/historyRoutes.js";
import { createPresetRoutes } from "./routes/presetRoutes.js";
import { HttpError } from "./utils/validation.js";

export function createApp({ db, config, accountMail }) {
  const app = express();

  app.disable("x-powered-by");
  if (config.trustProxy) {
    app.set("trust proxy", config.trustProxy);
  }

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: "same-site" },
    })
  );

  const allowedOriginSet = new Set(config.allowedOrigins);
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOriginSet.has(origin)) {
          callback(null, true);
          return;
        }
        callback(
          new HttpError(403, "CORS_FORBIDDEN", "Origin is not permitted.")
        );
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "X-CSRF-Token"],
    })
  );

  const pro = createProService(db);
  app.post("/api/billing/razorpay/webhook", express.raw({ type: "application/json", limit: "1mb" }), pro.webhook);
  const parsePro = express.json({ limit: "512kb" });
  const parseDefault = express.json({ limit: "64kb" });
  app.use((req, res, next) => (req.path.startsWith("/api/pro/") ? parsePro : parseDefault)(req, res, next));
  app.use(cookieParser());

  // Health & readiness probes bypass rate limiting for reliable platform checks
  const healthController = createHealthController(db);
  app.use("/api", createHealthRoutes(healthController));

  const apiLimiter = createApiRateLimiter(config);
  const authLimiter = createAuthRateLimiter(config);

  app.use("/api", apiLimiter);
  app.use(createAttachSessionMiddleware(db, config));
  app.use("/api", createCsrfMiddleware(config));

  const links = createAccountLinks(db, config, accountMail);
  const authController = createAuthController(db, config, {
    links,
    proAvailable: pro.enabled,
  });
  const presetsController = createPresetsController(db);
  const historyController = createHistoryController(db);

  app.get("/api/pro/plan", pro.planInfo);
  app.use("/api/pro", pro.router);
  app.use("/api/auth", createAuthRoutes(authController, authLimiter, links));
  app.use("/api/presets", createPresetRoutes(presetsController));
  app.use("/api/files", privateFiles(db));
  app.use("/api/history", createHistoryRoutes(historyController));
  app.use("/api/pro-interest", createInterestRoutes(createInterestController(db)));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
