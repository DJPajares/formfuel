import type messages from "../../messages/en.json";
import type { locale } from "./request";

// Typed message keys: a missing or misspelled key fails typecheck.
declare module "next-intl" {
  interface AppConfig {
    Locale: typeof locale;
    Messages: typeof messages;
  }
}
