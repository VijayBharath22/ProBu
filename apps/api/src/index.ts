import { healthResponseSchema } from "@probu/contracts";
import express from "express";
import { z } from "zod";

const portSchema = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.int().min(1).max(65535));

const port = portSchema.safeParse(process.env.PORT ?? "3000");
if (!port.success) {
  throw new Error("PORT must be an integer from 1 to 65535.");
}

const host = "127.0.0.1";
const app = express();
app.disable("x-powered-by");

const health = healthResponseSchema.parse({ status: "ok" });
app.get("/health", (_request, response) => {
  response.json(health);
});

app.listen(port.data, host, (error) => {
  if (error) {
    console.error(`API could not start: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  console.log(`API listening at http://${host}:${port.data}`);
});
