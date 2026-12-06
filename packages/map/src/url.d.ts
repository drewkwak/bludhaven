// Vite resolves `?url` imports to the asset URL.
declare module "*?url" {
  const url: string;
  export default url;
}
