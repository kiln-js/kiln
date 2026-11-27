// packages/core/src/env.ts
export type EnvType = "string" | "number" | "boolean";

type EnvValue<T extends EnvType> = T extends "number" ? number : T extends "boolean" ? boolean : string;

export interface EnvField<T extends EnvType = EnvType> {
    type: T;
    default?: EnvValue<T>;
}

type Schema = Record<string, EnvType | EnvField>;

export type EnvOf<S extends Schema> = {
    [K in keyof S]: S[K] extends EnvType
    ? EnvValue<S[K]>
    : S[K] extends { type: infer T extends EnvType }
    ? EnvValue<T>
    : never;
};

// Validates the schema against the source and returns typed values.
// Throws one error that lists every problem, not just the first.
export function defineEnv<S extends Schema>(
    schema: S,
    source: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {}
): EnvOf<S> {
    const out: Record<string, unknown> = {};
    const errors: string[] = [];

    for (const [key, def] of Object.entries(schema)) {
        const field: EnvField = typeof def === "string" ? { type: def } : def;
        const raw = source[key];

        if (raw === undefined || raw === "") {
            if (field.default !== undefined) out[key] = field.default;
            else errors.push(`${key} is required`);
            continue;
        }

        if (field.type === "number") {
            const n = Number(raw);
            if (Number.isNaN(n)) errors.push(`${key} must be a number, got "${raw}"`);
            else out[key] = n;
        } else if (field.type === "boolean") {
            out[key] = ["1", "true", "yes", "on"].includes(raw.toLowerCase());
        } else {
            out[key] = raw;
        }
    }

    if (errors.length) {
        throw new Error(`Invalid environment:\n  - ${errors.join("\n  - ")}`);
    }
    return out as EnvOf<S>;
}