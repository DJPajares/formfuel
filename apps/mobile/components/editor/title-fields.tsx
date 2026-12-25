import { DESCRIPTION_MAX } from "@formfuel/shared";
import Pencil from "lucide-react-native/icons/pencil";
import Plus from "lucide-react-native/icons/plus";
import { type ComponentRef, type ReactNode, useRef, useState } from "react";
import { View } from "react-native";
import { TextInput } from "../text";
import { Button, IconButton } from "../button";

/** Typed straight into the page: it looks like the text it is. */
const PLAIN = "min-h-11 rounded-lg border px-0 py-1 ios:leading-[0px]";

/** The name of a plan or a workout with what it is for, changed where they are read. */
export function TitleFields({
  title,
  description,
  words,
  large = false,
  between,
  onTitle,
  onDescription,
}: {
  title: string;
  description: string;
  words: { title: string; description: string; rename: string; describe: string };
  /** The page's own title. */
  large?: boolean;
  /** Under them, such as whether they are saved. */
  between?: ReactNode;
  onTitle: (title: string) => void;
  onDescription: (description: string) => void;
}) {
  const name = useRef<ComponentRef<typeof TextInput>>(null);
  const about = useRef<ComponentRef<typeof TextInput>>(null);
  /** Stays open while it is typed in, also once emptied. */
  const [describing, setDescribing] = useState(false);
  const shown = describing || description !== "";
  return (
    <View className="gap-0.5">
      <View className="flex-row items-center gap-1">
        <TextInput
          ref={name}
          accessibilityLabel={words.title}
          placeholder={words.title}
          value={title}
          maxLength={120}
          returnKeyType="done"
          onChangeText={onTitle}
          className={`${PLAIN} min-w-24 shrink font-extrabold text-foreground ${
            large ? "text-2xl md:text-3xl" : "text-xl md:text-2xl"
          } ${title.trim() ? "border-transparent" : "border-danger px-3"}`}
        />
        <IconButton
          quiet
          icon={Pencil}
          label={words.rename}
          onPress={() => name.current?.focus()}
        />
      </View>
      {shown && (
        <TextInput
          ref={about}
          accessibilityLabel={words.description}
          placeholder={words.description}
          value={description}
          maxLength={DESCRIPTION_MAX}
          multiline
          onLayout={() => describing && description === "" && about.current?.focus()}
          onFocus={() => setDescribing(true)}
          onChangeText={onDescription}
          className={`${PLAIN} border-transparent text-base text-muted-foreground`}
        />
      )}
      <View className="flex-row flex-wrap items-center gap-x-3">
        {between}
        {!shown && (
          <View className="-ml-3">
            <Button
              small
              fit
              variant="quiet"
              icon={Plus}
              label={words.describe}
              onPress={() => setDescribing(true)}
            />
          </View>
        )}
      </View>
    </View>
  );
}
