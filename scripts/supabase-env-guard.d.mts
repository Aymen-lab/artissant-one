export function loadEnvironments(): { productionRef: string; testRef: string };
export function projectRefFromUrl(value: string | undefined | null): string | null;
export function assertTestTarget(
  values: Record<string, string | undefined>,
  options: { context: string },
): string;
