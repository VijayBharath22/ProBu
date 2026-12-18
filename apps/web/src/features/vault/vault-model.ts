export type VaultEnvironment = {
  id: string;
  name: string;
  tone: "peach" | "yellow" | "mint" | "blue";
  revision?: number;
};
export type VaultVersion = {
  number: number;
  actor: string;
  date: string;
  action: string;
};
export type VaultVariable = {
  id: string;
  environmentId: string;
  name: string;
  versions: VaultVersion[];
  revision?: number;
};
export type VaultData = {
  environments: VaultEnvironment[];
  variables: VaultVariable[];
};
export type VaultImportRow = { name: string; conflict: boolean; line: number };
type Result<T> = T | Promise<T>;
export interface VaultSource {
  reveal(
    id: string,
    version: number,
    signal?: AbortSignal,
  ): Result<string | undefined>;
  history?(
    variable: VaultVariable,
    signal: AbortSignal,
  ): Promise<VaultVersion[]>;
  saveEnvironment(
    id: string | undefined,
    name: string,
    revision?: number,
  ): Result<void>;
  deleteEnvironment(
    id: string,
    revision?: number,
    confirmation?: string,
  ): Result<void>;
  saveVariable(input: {
    id?: string;
    environmentId: string;
    name: string;
    value?: string;
    revision?: number;
  }): Result<void>;
  deleteVariable(id: string, revision?: number): Result<void>;
  previewImport(
    environmentId: string,
    text: string,
  ): Result<{ rows: VaultImportRow[]; token: string }>;
  applyImport(
    environmentId: string,
    text: string,
    token: string,
    rows: VaultImportRow[],
  ): Result<void>;
  export(
    environmentId: string,
    examples: boolean,
    password?: string,
    signal?: AbortSignal,
  ): Result<string | Blob>;
}
