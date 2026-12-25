import Svg, { G, Rect } from "react-native-svg";
import { useColors } from "./colors";

/** The FormFuel mark (docs/brand/logo). Decorative: the app name beside it carries the meaning. */
export function BrandMark({ height }: { height: number }) {
  const colors = useColors();
  return (
    <Svg width={(height * 60) / 68} height={height} viewBox="20 16 60 68">
      <G transform="translate(6 0) skewX(-10)">
        <Rect x={30} y={18} width={17} height={64} rx={3} fill={colors.foreground} />
        <Rect x={30} y={18} width={46} height={17} rx={3} fill={colors.foreground} />
        <Rect x={52} y={43} width={22} height={15} rx={3} fill={colors.primary} />
      </G>
    </Svg>
  );
}
