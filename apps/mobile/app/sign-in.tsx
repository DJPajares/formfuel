import { View } from "react-native";
import { Screen } from "../components/screen";
import { SignInForm } from "../components/sign-in-form";

export default function SignInScreen() {
  return (
    <Screen>
      <View className="w-full max-w-md self-center">
        <SignInForm />
      </View>
    </Screen>
  );
}
