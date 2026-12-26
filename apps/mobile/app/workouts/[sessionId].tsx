import { useLocalSearchParams } from "expo-router";
import { WorkoutView } from "../../components/progress/workout-view";

/** One of their own workouts, with their coach's replies. */
export default function WorkoutScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  return <WorkoutView key={sessionId} sessionId={sessionId} />;
}
