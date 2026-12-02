import dotenv from "dotenv";

dotenv.config({ path: ".env.local" });
if (!process.env.SKIP_ENV_VALIDATION) {
  process.env.SKIP_ENV_VALIDATION = "true";
}
