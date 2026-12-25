import { createContext, use } from "react";
export type View = "client" | "coach";
export const Ctx = createContext<any>(null);
export const useAccount = () => use(Ctx);
export const isSolo = () => true;
export const useOpenView = () => () => {};
