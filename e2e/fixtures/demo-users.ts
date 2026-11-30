// Demo accounts created by supabase/seed.sql in the isolated test project.
export const DEMO_PASSWORD = process.env.E2E_DEMO_PASSWORD ?? "Artissant-Demo-2026!";

export const DEMO_USERS = {
  "atlas-owner": {
    email: "owner.atlas@demo.artissant.test",
    company: "Menuiserie Atlas Alu",
    role: "owner",
  },
  "atlas-admin": {
    email: "admin.atlas@demo.artissant.test",
    company: "Menuiserie Atlas Alu",
    role: "admin",
  },
  "atlas-sales": {
    email: "sales.atlas@demo.artissant.test",
    company: "Menuiserie Atlas Alu",
    role: "sales",
  },
  "carthage-owner": {
    email: "owner.carthage@demo.artissant.test",
    company: "Alu Carthage Fermetures",
    role: "owner",
  },
  "carthage-admin": {
    email: "admin.carthage@demo.artissant.test",
    company: "Alu Carthage Fermetures",
    role: "admin",
  },
  "carthage-sales": {
    email: "sales.carthage@demo.artissant.test",
    company: "Alu Carthage Fermetures",
    role: "sales",
  },
} as const;

export type DemoUser = keyof typeof DEMO_USERS;

export const storageStateFor = (user: DemoUser) => `e2e/.auth/${user}.json`;
