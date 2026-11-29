import { getRequestConfig } from "next-intl/server";
import messages from "../../messages/en.json";

// English only at launch (PRD §20.2), with no locale in URLs. Adding a language means adding a
// catalog and choosing the locale here (for example from the user's profile), not new routes.
export const locale = "en";

export default getRequestConfig(async () => ({ locale, messages }));
