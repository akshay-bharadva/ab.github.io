// Empties Next's fetch cache (.next/cache/fetch-cache) before a build.
//
// The build reads the database with fetch, and Next keeps those answers in
// that folder across builds. A later build replayed weeks-old ones: an old
// schema version, documents added since missing, archived posts still listed.
// Telling fetch not to cache isn't an option: with `output: "export"` that
// makes the page dynamic and the export fails. So each build starts empty;
// within one build the cache still keeps every page on the same answers.
import { rmSync } from "node:fs";

rmSync(".next/cache/fetch-cache", { recursive: true, force: true });
