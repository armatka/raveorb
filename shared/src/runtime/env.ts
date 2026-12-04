type RuntimeGlobals = typeof globalThis & {
  Deno?: { env: { get(name: string): string | undefined } };
  process?: { env?: Record<string, string | undefined> };
};

export function readSecret(name: string): string | undefined {
  const runtime = globalThis as RuntimeGlobals;
  return runtime.Deno?.env.get(name) ?? runtime.process?.env?.[name];
}
