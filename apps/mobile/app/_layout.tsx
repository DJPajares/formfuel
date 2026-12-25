import { Stack } from "expo-router";
import { IntlProvider } from "use-intl";
import messages from "../messages/en.json";
export default function L() { return <IntlProvider locale="en" messages={messages}><Stack screenOptions={{ headerShown: false }} /></IntlProvider>; }
