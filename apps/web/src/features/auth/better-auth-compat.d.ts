// Better Auth's shared types mention its optional Bun server adapter.
// ProBu's browser client does not import or use that runtime.
declare module "bun:sqlite" {
  export interface Database {
    query(sql: string): unknown;
  }
}
