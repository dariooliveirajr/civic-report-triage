import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/shared/config.js";

const databaseUrl = "postgres://triage:triage@localhost:5432/triage";

describe("loadConfig", () => {
  it("uses defaults for HOST, PORT and LOG_LEVEL", () => {
    expect(loadConfig({ DATABASE_URL: databaseUrl })).toEqual({
      HOST: "0.0.0.0",
      PORT: 3000,
      LOG_LEVEL: "info",
      DATABASE_URL: databaseUrl,
    });
  });

  it("reads and coerces valid values", () => {
    expect(
      loadConfig({
        HOST: "127.0.0.1",
        PORT: "8080",
        LOG_LEVEL: "debug",
        DATABASE_URL: databaseUrl,
      }),
    ).toEqual({
      HOST: "127.0.0.1",
      PORT: 8080,
      LOG_LEVEL: "debug",
      DATABASE_URL: databaseUrl,
    });
  });

  it("throws on an invalid PORT", () => {
    expect(() => loadConfig({ PORT: "abc", DATABASE_URL: databaseUrl })).toThrow(/PORT/);
  });

  it("throws on an unknown LOG_LEVEL", () => {
    expect(() => loadConfig({ LOG_LEVEL: "loud", DATABASE_URL: databaseUrl })).toThrow(/LOG_LEVEL/);
  });

  it("throws when DATABASE_URL is missing", () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });

  it.each(["localhost:5432", "https://example.com/triage", "mysql://triage@localhost/triage"])(
    "throws on a DATABASE_URL that is not postgres: %s",
    (value) => {
      expect(() => loadConfig({ DATABASE_URL: value })).toThrow(/DATABASE_URL/);
    },
  );
});
