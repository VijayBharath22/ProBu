import type { VaultData, VaultSource } from "./vault-model";

const environments: VaultData["environments"] = [
  { id: "production", name: "Production", tone: "peach" },
  { id: "staging", name: "Staging", tone: "yellow" },
  { id: "development", name: "Development", tone: "blue" },
];

const examples = [
  ["DATABASE_URL", "production", "Vijay"],
  ["SESSION_SIGNING_KEY", "production", "Maya"],
  ["TELEMETRY_API_KEY", "production", "Eli"],
  ["OAUTH_CLIENT_SECRET", "production", "Vijay"],
  ["STORAGE_ACCESS_KEY", "staging", "Maya"],
  ["REDIS_URL", "staging", "Eli"],
  ["SANDBOX_TOKEN", "development", "Maya"],
] as const;

export function createVaultFixture(): VaultSource & { read(): VaultData } {
  let data: VaultData = {
    environments: structuredClone(environments),
    variables: [],
  };
  const values = new Map<string, Map<number, string>>();
  for (const [name, environmentId, actor] of examples) {
    const versions = [
      { number: 1, actor, date: "Dec 14", action: "Added the variable" },
    ];
    if (name === "DATABASE_URL")
      versions.unshift({
        number: 2,
        actor: "Maya",
        date: "Dec 16",
        action: "Updated the value",
      });
    data.variables.push({ id: name, environmentId, name, versions });
    values.set(
      name,
      new Map(
        versions.map(({ number }) => [
          number,
          `fictional_${name.toLowerCase()}_v${number}`,
        ]),
      ),
    );
  }
  function saveVariable({
    id,
    environmentId,
    name,
    value,
  }: Parameters<VaultSource["saveVariable"]>[0]) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name))
      throw new Error("Enter a valid environment variable name.");
    if (
      data.variables.some(
        (variable) =>
          variable.environmentId === environmentId &&
          variable.name === name &&
          variable.id !== id,
      )
    )
      throw new Error("That name is already in use in this environment.");
    const previous = data.variables.find((variable) => variable.id === id);
    const key = id ?? crypto.randomUUID();
    const versions = previous?.versions ?? [];
    const number = (versions[0]?.number ?? 0) + 1;
    if (value !== undefined) {
      const history = values.get(key) ?? new Map<number, string>();
      history.set(number, value);
      if (history.size > 11) history.delete(number - 11);
      values.set(key, history);
    }
    const variable = {
      id: key,
      environmentId,
      name,
      versions:
        value === undefined
          ? versions
          : [
              {
                number,
                actor: "Maya",
                date: "Just now",
                action: previous ? "Updated the value" : "Added the variable",
              },
              ...versions,
            ].slice(0, 11),
    };
    const variables = previous
      ? data.variables.map((item) => (item.id === key ? variable : item))
      : [...data.variables, variable];
    data = { ...data, variables };
  }
  let assignments: {
    name: string;
    value: string;
    line: number;
    conflict: boolean;
  }[] = [];
  return {
    read: () => data,
    reveal: (id, version) => values.get(id)?.get(version),
    saveEnvironment(id, name) {
      name = name.trim();
      if (!name) throw new Error("Enter an environment name.");
      if (
        data.environments.some(
          (env) =>
            env.name.toLowerCase() === name.toLowerCase() && env.id !== id,
        )
      )
        throw new Error("That environment name is already in use.");
      data = {
        ...data,
        environments: id
          ? data.environments.map((env) =>
              env.id === id ? { ...env, name } : env,
            )
          : [
              ...data.environments,
              { id: crypto.randomUUID(), name, tone: "mint" },
            ],
      };
    },
    deleteEnvironment(id) {
      if (data.environments.length < 2)
        throw new Error("Keep at least one environment.");
      for (const variable of data.variables)
        if (variable.environmentId === id) values.delete(variable.id);
      data = {
        environments: data.environments.filter((env) => env.id !== id),
        variables: data.variables.filter((item) => item.environmentId !== id),
      };
    },
    saveVariable,
    deleteVariable(id) {
      values.delete(id);
      data = {
        ...data,
        variables: data.variables.filter((item) => item.id !== id),
      };
    },
    previewImport(environmentId, source) {
      // Preview fixtures exercise conflict decisions. The server will own dotenv parsing.
      assignments = source.split(/\r?\n/).flatMap((text, index) => {
        if (!text.trim() || text.trimStart().startsWith("#")) return [];
        const match = text.match(
          /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/,
        );
        if (!match)
          throw new Error(`Check the assignment on line ${index + 1}.`);
        const name = match[1]!;
        const input = match[2]!;
        const value = input.trim().replace(/^(["'])(.*)\1$/, "$2");
        return [
          {
            name,
            value,
            conflict: data.variables.some(
              (item) =>
                item.environmentId === environmentId && item.name === name,
            ),
            line: index + 1,
          },
        ];
      });
      return {
        token: "fixture",
        rows: assignments.map(({ name, line, conflict }) => ({
          name,
          line,
          conflict,
        })),
      };
    },
    applyImport(environmentId, _text, _token, rows) {
      for (const { name, value } of assignments.filter((row) =>
        rows.some((selected) => selected.line === row.line),
      )) {
        const previous = data.variables.find(
          (item) => item.name === name && item.environmentId === environmentId,
        );
        saveVariable({ id: previous?.id, environmentId, name, value });
      }
    },
    export(environmentId, examples) {
      return data.variables
        .filter((variable) => variable.environmentId === environmentId)
        .map(
          ({ id, name, versions }) =>
            `${name}=${examples ? "" : JSON.stringify(values.get(id)?.get(versions[0]!.number) ?? "")}\n`,
        )
        .join("");
    },
  };
}
