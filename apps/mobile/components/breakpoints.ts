import { useWindowDimensions } from "react-native";

/** From these widths the tabs sit at the side: a rail on tablets, then a sidebar (PRD §4.3). */
export const RAIL_WIDTH = 768;
export const SIDEBAR_WIDTH = 1024;

/** What is under each other on a phone goes side by side. */
export const useBeside = () => useWindowDimensions().width >= RAIL_WIDTH;
