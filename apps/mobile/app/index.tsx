import { useState } from "react";
import { View } from "react-native";
import { Button } from "../components/button";
import { LiveWorkout } from "../components/live/live-workout";
import { LogMeal } from "../components/nutrition/log-meal";
import { Screen } from "../components/screen";
import { Sheet } from "../components/sheet";
import { WorkoutPreview } from "../components/workout-preview";
import raw from "../lib/day.json";
import { useOpenWorkout } from "../lib/live";
import { writeSaved } from "../lib/saved";
const day = raw as any;
writeSaved(`day:${day.dayId}` as any, "x", day);
export default function Index() {
  const [mode, setMode] = useState("");
  const open = useOpenWorkout("x");
  if (mode === "live") return <LiveWorkout clientId="x" unit="kg" day={day} scheduledId={null} workout={open} onLeave={() => setMode("")} />;
  return (
    <Screen>
      {["live", "preview", "food"].map((m) => (<View key={m} className="flex-row"><Button label={`Open ${m}`} onPress={() => setMode(m)} /></View>))}
      {mode === "preview" && <WorkoutPreview workout={{ dayId: day.dayId, title: day.title, meta: "Tue, Dec 29" }} start={{ label: "Start workout" }} onClose={() => setMode("")} />}
      {mode === "food" && <Sheet tall title="Log a meal" description="Pick a food, measure with your hand, or enter numbers." closeLabel="Close" onClose={() => setMode("")}><LogMeal level="calories_protein" onLog={() => setMode("")} /></Sheet>}
    </Screen>
  );
}
