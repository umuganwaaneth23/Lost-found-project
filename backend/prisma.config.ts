import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadDotEnv } from "dotenv";
import { defineConfig, env } from "prisma/config";

const projectDirectory = path.dirname(fileURLToPath(import.meta.url));
loadDotEnv({ path: path.join(projectDirectory, ".env") });

const databaseCommand = ["db", "migrate", "studio"].includes(process.argv[2]);
const databaseUrl = process.env.DIRECT_URL || process.env.DATABASE_URL;

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: {
    url: databaseUrl || (
      databaseCommand
        ? env("DATABASE_URL")
        : "postgresql://generate:generate@localhost:5432/claimback?schema=public"
    ),
  },
});
