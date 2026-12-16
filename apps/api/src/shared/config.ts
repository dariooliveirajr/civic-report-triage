import * as zod from "zod";

/** Empty values (KEY= in .env) count as not set, so defaults apply. */
function withoutEmptyValues(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(environment).filter(([, value]) => value !== ""));
}

const configSchema = zod.object({
  HOST: zod.string().min(1).default("0.0.0.0"),
  PORT: zod.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: zod
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  DATABASE_URL: zod.url({ protocol: /^postgres(ql)?$/ }),
  // Optional: without keys the app still lists reports; drafting answers 503.
  LLM_API_KEY: zod.string().min(1).optional(),
  LLM_MODEL: zod.string().min(1).default("gemini-3.8-flash"),
  // Comma-separated; tried in order when LLM_MODEL is overloaded or too slow.
  LLM_FALLBACK_MODELS: zod
    .string()
    .default("gemini-3.5-flash")
    .transform((text) =>
      text
        .split(",")
        .map((name) => name.trim())
        .filter((name) => name !== ""),
    ),
  EMBEDDING_API_KEY: zod.string().min(1).optional(),
  EMBEDDING_MODEL: zod.string().min(1).default("voyage-4"),
});

export type Config = zod.infer<typeof configSchema>;

/**
 * Reads and validates config from environment variables. Throws with a
 * readable list of the invalid variables, so the server refuses to start
 * on bad config.
 */
export function loadConfig(environment: NodeJS.ProcessEnv = process.env): Config {
  const result = configSchema.safeParse(withoutEmptyValues(environment));
  if (!result.success) {
    throw new Error(`Invalid config:\n${zod.prettifyError(result.error)}`);
  }
  return result.data;
}
