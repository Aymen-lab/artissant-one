// Password policy shared by sign-up and password reset. The same rule is enforced by Supabase Auth
// (minimum length 10, letters and digits required: docs/operations/beta-deployment.md, "Auth settings"),
// so this check only gives the user an early, French answer.
export const PASSWORD_MIN_LENGTH = 10;

export type PasswordProblem = "too_short" | "letters_digits";

export function passwordProblem(password: string): PasswordProblem | null {
  if (password.length < PASSWORD_MIN_LENGTH) return "too_short";
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return "letters_digits";
  return null;
}
