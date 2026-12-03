// Variables, conditions et modèles de texte. Même logique que server/dashhub/logic.py.

export type State = Record<string, any>;

export function resolve(state: any, path: string): any {
  let node = state;
  for (const part of String(path).split(".")) {
    if (node == null) return undefined;
    node = node[part];
  }
  return node;
}

/**
 * Lit la variable désignée par un modèle comme "sonar.{mix}.{channel}.muted".
 * {champ} et {champ|lower} sont remplacés par les valeurs de l'action. La lecture se fait
 * segment par segment, donc une valeur qui contient un point (discord.exe) reste une seule clé.
 */
export function lookup(state: any, template: string, params: Record<string, any>): any {
  let node = state;
  for (const seg of template.split(".")) {
    if (node == null) return undefined;
    node = node[
      seg.replace(/\{(\w+)(?:\|(\w+))?\}/g, (_, key, filter) => {
        const value = String(params[key] ?? "");
        return filter === "lower" ? value.toLowerCase() : value;
      })
    ];
  }
  return node;
}

const num = (v: any) => (v === null || v === undefined || v === "" || isNaN(Number(v)) ? null : Number(v));

export function test(state: State, path: string, op: string, value?: any): boolean {
  const v = resolve(state, path);
  if (op === "true") return Boolean(v);
  if (op === "false") return !v;
  if (op === "contains") return String(v ?? "").toLowerCase().includes(String(value).toLowerCase());
  const a = num(v), b = num(value);
  if (op === "==" || op === "!=") {
    const same = a !== null && b !== null ? a === b : String(v).toLowerCase() === String(value).toLowerCase();
    return same === (op === "==");
  }
  if (a === null || b === null) return false;
  return ({ ">": a > b, "<": a < b, ">=": a >= b, "<=": a <= b } as Record<string, boolean>)[op] ?? false;
}

export type Cond = { path: string; op: string; value?: any };

/** Plusieurs conditions: "and" (toutes vraies, par défaut) ou "or" (au moins une). Comme test_all côté serveur. */
export function testAll(state: State, conds: Cond[], join?: string): boolean {
  const ok = (c: Cond) => test(state, c.path, c.op, c.value);
  return join === "or" ? conds.some(ok) : conds.every(ok);
}

/** Remplace {chemin.de.variable} dans un texte. */
export function render(template: string, state: State): string {
  return String(template ?? "").replace(/\{([\w.]+)\}/g, (_, path) => {
    const v = resolve(state, path);
    return v === null || v === undefined ? "" : String(v);
  });
}

/** Liste les chemins de variables disponibles, pour les suggestions de l'éditeur. */
export function paths(state: any, prefix = "", depth = 0, out: string[] = []): string[] {
  if (state && typeof state === "object" && !Array.isArray(state) && depth < 4) {
    for (const key of Object.keys(state)) paths(state[key], prefix ? `${prefix}.${key}` : key, depth + 1, out);
  } else if (prefix && !Array.isArray(state)) {
    out.push(prefix);
  }
  return out;
}
