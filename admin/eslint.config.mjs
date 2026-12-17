import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // This dashboard has no backend of its own — every page fetches straight
    // from Supabase on mount in a plain `useEffect(() => { load() }, [])`.
    // That's the pattern react-hooks/set-state-in-effect warns about (it's
    // tuned for state that should instead be derived or synced from props),
    // but a one-shot client-side data fetch is exactly what it's meant for
    // here, so the rule doesn't fit this project's architecture.
    rules: {
      "react-hooks/set-state-in-effect": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Previous (pre-V3) dashboard kept for reference only.
    "legacy-v2/**",
  ]),
]);

export default eslintConfig;
