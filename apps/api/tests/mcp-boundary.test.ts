import { readFile, readdir } from "node:fs/promises";
import { expect, it } from "vitest";

it("keeps sensitive domain modules outside the MCP transport layer", async () => {
  const root = new URL("../src/mcp/", import.meta.url);
  const files = await readdir(root, { recursive: true });
  for (const file of files.filter((name) => name.endsWith(".ts"))) {
    const source = await readFile(new URL(file, root), "utf8");
    expect(source, file).not.toMatch(
      /(?:from\s+|import\s*\(\s*|import\s+)["'][^"']*\/(?:vault|files|auth|projects)\//,
    );
  }
});
