// Generated RPC argument types mark every SQL parameter as non-null, even where the
// function accepts NULL. Use this only for parameters whose SQL definition allows NULL.
export function sqlNull<T>(value: T | null | undefined): T {
  return (value ?? null) as T;
}
