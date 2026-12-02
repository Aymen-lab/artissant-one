export type Environments = { obsoleteRef: string; testRef: string; betaRef: string };
export function loadEnvironments(file?: string): Environments;
export function projectRefFromUrl(value: string | undefined | null): string | null;
export function assertTestTarget(
  values: Record<string, string | undefined>,
  options: { context: string; environments?: Environments },
): string;
export function assertBetaTarget(
  values: Record<string, string | undefined>,
  options: { context: string; environments?: Environments },
): string;
export function assertNoSecretInClientEnv(
  env: Record<string, string | undefined>,
  options: { context: string },
): void;
