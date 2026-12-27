import js from "@eslint/js";
import eslintPluginPrettier from "eslint-plugin-prettier/recommended";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

// R-16 / T130: physical-direction Tailwind classes break RTL. Use the logical ones instead
// (ms-/me-/ps-/pe-/start-/end-/text-start/text-end/border-s/border-e/rounded-s/rounded-e).
const PHYSICAL_CLASS =
  /(?<![\w-])-?(?:(?:scroll-)?[mp][lr]-[\w[.]|(?:left|right)-[\w[.]|text-(?:left|right)(?![\w-])|border-[lr](?![a-z])|rounded-(?:[lr]|[tb][lr])(?![a-z]))/;
const LOGICAL_HINT = {
  ml: "ms",
  mr: "me",
  pl: "ps",
  pr: "pe",
  left: "start",
  right: "end",
  "text-left": "text-start",
  "text-right": "text-end",
  "border-l": "border-s",
  "border-r": "border-e",
  "rounded-l": "rounded-s",
  "rounded-r": "rounded-e",
};
const CLASS_HELPERS = new Set(["cn", "cva", "clsx", "twMerge", "classNames"]);

function inClassContext(node) {
  for (let current = node.parent; current; current = current.parent) {
    if (current.type === "JSXAttribute") {
      const name = current.name && current.name.name;
      return typeof name === "string" && /class(Name)?$/i.test(name);
    }
    if (
      current.type === "CallExpression" &&
      current.callee.type === "Identifier" &&
      CLASS_HELPERS.has(current.callee.name)
    ) {
      return true;
    }
    if (
      current.type === "VariableDeclarator" &&
      current.id.type === "Identifier" &&
      /(class(es|Name)?|cls|Variants?)$/i.test(current.id.name)
    ) {
      return true;
    }
  }
  return false;
}

const logicalDirection = {
  meta: {
    type: "problem",
    docs: { description: "Reject physical-direction Tailwind classes (RTL readiness, R-16)." },
    schema: [],
  },
  create(context) {
    function check(node, text) {
      if (typeof text !== "string" || !inClassContext(node)) return;
      const match = text.match(PHYSICAL_CLASS);
      if (!match) return;
      const token = match[0].replace(/^-/, "");
      const key = Object.keys(LOGICAL_HINT).find((k) => token.startsWith(k));
      context.report({
        node,
        message: `Physical-direction class "${match[0]}" — use the logical form${key ? ` (${key} → ${LOGICAL_HINT[key]})` : ""}.`,
      });
    }
    return {
      Literal: (node) => check(node, node.value),
      TemplateElement: (node) => check(node, node.value.cooked),
    };
  },
};

export default tseslint.config(
  {
    // Build output, generated reports, design references and local artifacts are not maintained source.
    ignores: [
      "dist",
      ".output",
      ".vinxi",
      ".nitro",
      ".wrangler",
      "e2e/.report",
      "e2e/.build",
      "e2e/.results",
      "src/routeTree.gen.ts",
      "design/**",
      "mockups/**",
      "prototype/**",
      "Artissant-One-Specification/**",
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "server-only",
              message:
                "TanStack Start does not use the Next.js `server-only` package. Rename the module to `*.server.ts` or mark it with `@tanstack/react-start/server-only`.",
            },
          ],
        },
      ],
      "react-refresh/only-export-components": [
        "warn",
        {
          allowConstantExport: true,
          // shadcn variant helpers and hooks that live beside their provider component.
          allowExportNames: [
            "buttonVariants",
            "numericInputProps",
            "useAuth",
            "usePageHeader",
            "useDeclaredPageHeader",
          ],
        },
      ],
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
  {
    files: ["src/**/*.tsx"],
    plugins: { artissant: { rules: { "logical-direction": logicalDirection } } },
    rules: { "artissant/logical-direction": "error" },
  },
  eslintPluginPrettier,
);
