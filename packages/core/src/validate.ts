// Form validation shared by server actions and client code.
//
//   const PostForm = {
//     title: v.string().min(3).max(120),
//     email: v.string().email(),
//     age: v.number().int().min(13).optional(),
//     published: v.boolean(),
//     status: v.enum(["draft", "live"] as const),
//   };
//   const result = validate(PostForm, formValues);

export type Result<T> = { ok: true; value: T } | { ok: false; message: string };
const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = (message: string): Result<never> => ({ ok: false, message });

export interface Field<T> {
    parse(raw: unknown): Result<T>;
}

type Check<T> = (value: T) => string | null;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isEmpty = (raw: unknown) => raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "");

export class Base<T> implements Field<T> {
    protected checks: Check<T>[] = [];
    protected isOptional = false;

    constructor(protected readonly coerce: (raw: unknown) => Result<T>) { }

    protected add(check: Check<T>): this {
        return this.clone({ checks: [...this.checks, check] });
    }

    protected clone(patch: Record<string, unknown>): this {
        const copy = Object.create(Object.getPrototypeOf(this)) as this;
        return Object.assign(copy, this, patch);
    }

    optional(): Base<T | undefined> {
        return this.clone({ isOptional: true }) as unknown as Base<T | undefined>;
    }

    parse(raw: unknown): Result<T> {
        if (isEmpty(raw)) return this.isOptional ? ok(undefined as T) : fail("This field is required.");
        const base = this.coerce(raw);
        if (!base.ok) return base;
        for (const check of this.checks) {
            const message = check(base.value);
            if (message) return fail(message);
        }
        return base;
    }
}

export class StringField extends Base<string> {
    min(n: number, message?: string): this {
        return this.add((v) => (v.length >= n ? null : message ?? `Use at least ${n} characters.`));
    }
    max(n: number, message?: string): this {
        return this.add((v) => (v.length <= n ? null : message ?? `Use at most ${n} characters.`));
    }
    email(message = "Enter a valid email address."): this {
        return this.add((v) => (EMAIL.test(v) ? null : message));
    }
    matches(pattern: RegExp, message = "Invalid format."): this {
        return this.add((v) => (pattern.test(v) ? null : message));
    }
}

export class NumberField extends Base<number> {
    min(n: number, message?: string): this {
        return this.add((v) => (v >= n ? null : message ?? `Must be at least ${n}.`));
    }
    max(n: number, message?: string): this {
        return this.add((v) => (v <= n ? null : message ?? `Must be at most ${n}.`));
    }
    int(message = "Must be a whole number."): this {
        return this.add((v) => (Number.isInteger(v) ? null : message));
    }
}

export class BooleanField extends Base<boolean> {
    // An unchecked checkbox is missing from the form, which means false.
    parse(raw: unknown): Result<boolean> {
        if (isEmpty(raw)) return ok(false);
        return super.parse(raw);
    }
}

export const v = {
    string: () => new StringField((raw) => ok(String(raw).trim())),
    number: () =>
        new NumberField((raw) => {
            const n = typeof raw === "number" ? raw : Number(String(raw).trim());
            return Number.isFinite(n) ? ok(n) : fail("Enter a number.");
        }),
    boolean: () => new BooleanField((raw) => ok(raw === true || ["on", "true", "1"].includes(String(raw).toLowerCase()))),
    enum: <const V extends readonly string[]>(values: V) =>
        new Base<V[number]>((raw) =>
            (values as readonly string[]).includes(String(raw))
                ? ok(String(raw) as V[number])
                : fail(`Choose one of: ${values.join(", ")}.`)
        ),
};

export type Schema = Record<string, Field<any>>;
export type Infer<F> = F extends Field<infer T> ? T : never;

export type Validated<S extends Schema> =
    | { ok: true; data: { [K in keyof S]: Infer<S[K]> } }
    | { ok: false; errors: Partial<Record<keyof S, string>>; values: Record<string, unknown> };

export function validate<S extends Schema>(schema: S, input: Record<string, unknown>): Validated<S> {
    const data: Record<string, unknown> = {};
    const errors: Record<string, string> = {};

    for (const key of Object.keys(schema)) {
        const result = schema[key].parse(input[key]);
        if (result.ok) data[key] = result.value;
        else errors[key] = result.message;
    }

    return Object.keys(errors).length > 0
        ? { ok: false, errors: errors as Partial<Record<keyof S, string>>, values: input }
        : { ok: true, data: data as { [K in keyof S]: Infer<S[K]> } };
}