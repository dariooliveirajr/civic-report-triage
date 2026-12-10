import { fileURLToPath } from "node:url";

/** The repository root, also when a script runs with apps/api as working directory. */
export const repositoryRoot = fileURLToPath(new URL("../../../../", import.meta.url));
