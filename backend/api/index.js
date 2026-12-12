// Vercel entry point. Apply migrations separately before promoting a release.
// Never fall back to an ephemeral database if provisioning is incomplete.
import { createApp } from "../app.js";
import { loadConfig } from "../config/env.js";
import { remoteClient, remoteDatabase } from "../db/remote.js";

if (process.env.RAZORPAY_KEY_ID && !process.env.RAZORPAY_KEY_ID.startsWith("rzp_test_")) {
  throw new Error("This deployment only accepts Razorpay Test Mode credentials.");
}

const config = loadConfig({ NODE_ENV: "production" });
const db = remoteDatabase(remoteClient());
export default createApp({ db, config });
