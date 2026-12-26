import { Geist_400Regular } from "@expo-google-fonts/geist/400Regular";
import { Geist_500Medium } from "@expo-google-fonts/geist/500Medium";
import { Geist_600SemiBold } from "@expo-google-fonts/geist/600SemiBold";
import { Geist_700Bold } from "@expo-google-fonts/geist/700Bold";
import { Geist_800ExtraBold } from "@expo-google-fonts/geist/800ExtraBold";
import { useFonts } from "expo-font";
import { Slot } from "expo-router";
import { IntlProvider } from "use-intl";
import messages from "../messages/en.json";
export default function L() {
  const [r, f] = useFonts({ Geist_400Regular, Geist_500Medium, Geist_600SemiBold, Geist_700Bold, Geist_800ExtraBold });
  if (!r && !f) return null;
  return <IntlProvider locale="en" messages={messages}><Slot /></IntlProvider>;
}
