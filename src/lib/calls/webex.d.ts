// The webex package has no type declarations for its slim entry point.
declare module "webex/meetings" {
  const Webex: { init(options: unknown): unknown };
  export default Webex;
}
declare module "@webex/storage-adapter-local-storage" {
  const LocalStorageAdapter: new (namespace: string) => unknown;
  export default LocalStorageAdapter;
}
