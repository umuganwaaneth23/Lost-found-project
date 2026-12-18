import { cpSync } from "node:fs";

cpSync(
  new URL("../../backend/public/documentation/", import.meta.url),
  new URL("../dist/documentation/", import.meta.url),
  { recursive: true },
);
