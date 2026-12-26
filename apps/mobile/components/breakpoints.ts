import { useWindowDimensions } from "react-native";

/** From these widths the tabs sit at the side: a rail on tablets, then a sidebar (PRD §4.3). */
export const RAIL_WIDTH = 768;
export const SIDEBAR_WIDTH = 1024;
/** Below this, the narrowest phones: a big number or a long label gets shorter. */
export const NARROW_WIDTH = 375;
/** From here a list and what is opened from it fit beside each other. */
export const TWO_PANE_WIDTH = 1280;

/** From here pages have the web's desktop layout. */
export const useDesktop = () => useWindowDimensions().width >= SIDEBAR_WIDTH;

/** What is under each other on a phone goes side by side. */
export const useBeside = () => useWindowDimensions().width >= RAIL_WIDTH;
