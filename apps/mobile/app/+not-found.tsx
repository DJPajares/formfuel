import { Redirect } from "expo-router";
import { savedAccount } from "../lib/supabase";

/** A link this app doesn't know opens Today, or sign-in when signed out. */
export default function NotFound() {
  return <Redirect href={savedAccount() ? "/" : "/sign-in"} />;
}
