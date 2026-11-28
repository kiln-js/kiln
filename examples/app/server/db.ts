import { createDb, memoryAdapter } from "@kiln-js/db";

export const db = createDb(memoryAdapter());