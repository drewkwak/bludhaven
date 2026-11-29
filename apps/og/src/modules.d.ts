declare module "*.wasm" {
  const mod: WebAssembly.Module;
  export default mod;
}
declare module "*.woff" {
  const data: ArrayBuffer;
  export default data;
}
