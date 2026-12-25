import type messages from "./messages/en.json";

// Typed message keys: a missing or misspelled key fails typecheck.
declare module "use-intl" {
  interface AppConfig {
    Messages: typeof messages;
  }
}
