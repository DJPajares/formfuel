declare module "*.css";
declare module "*.wav" {
  /** What Metro makes of a bundled sound. */
  const asset: number;
  export default asset;
}
