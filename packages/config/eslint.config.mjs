// Shared ESLint config for TypeScript packages that are not Next.js apps.
import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(js.configs.recommended, ...tseslint.configs.recommended, {
  ignores: ["dist/**", "coverage/**"],
});
