import { createHighlighterCore } from "shiki/core";
import { createOnigurumaEngine } from "shiki/engine/oniguruma";

const languages = {
  javascript: () => import("shiki/langs/javascript.mjs"),
  typescript: () => import("shiki/langs/typescript.mjs"),
  tsx: () => import("shiki/langs/tsx.mjs"),
  jsx: () => import("shiki/langs/jsx.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  html: () => import("shiki/langs/html.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  bash: () => import("shiki/langs/bash.mjs"),
  sql: () => import("shiki/langs/sql.mjs"),
  python: () => import("shiki/langs/python.mjs"),
};
const aliases: Record<string, string> = {
  js: "javascript",
  ts: "typescript",
  sh: "bash",
  shell: "bash",
  py: "python",
};
let highlighter: ReturnType<typeof createHighlighterCore> | undefined;
const loaded = new Map<string, Promise<void>>();

export async function highlightCode(code: string, language: string) {
  const name = aliases[language] ?? language;
  if (!Object.hasOwn(languages, name)) return;
  const engine = await (highlighter ??= createHighlighterCore({
    themes: [import("shiki/themes/github-light.mjs")],
    langs: [],
    engine: createOnigurumaEngine(import("shiki/wasm")),
  }));
  let grammar = loaded.get(name);
  if (!grammar) {
    grammar = engine
      .loadLanguage(languages[name as keyof typeof languages]())
      .catch((error: unknown) => {
        loaded.delete(name);
        throw error;
      });
    loaded.set(name, grammar);
  }
  await grammar;
  return engine.codeToTokensBase(code, { lang: name, theme: "github-light" });
}
