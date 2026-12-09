import { Refs } from "./parse";

/** The brace-balanced group that opens at `from`, and the offset just past it. */
function group(text: string, from: number): [string, number] | null {
  if (text[from] !== "{") return null;
  let depth = 0;
  for (let k = from; k < text.length; k++) {
    const ch = text[k];
    if (ch === "\\") k++;
    else if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return [text.slice(from + 1, k), k + 1];
  }
  return null;
}

/** A number as TeX wrote it (`{\relax 3}`, `{\textup {(3)}}`), without its markup. */
const plain = (v: string) => v.replace(/\\[A-Za-z@]+\s*/g, "").replace(/[{}]/g, "").trim();

/**
 * Labels and citation numbers from a LaTeX .aux file, and the chapter .aux
 * files it pulls in with \@input (to be read the same way).
 */
export function readAux(aux: string, into: Refs): { refs: Refs; inputs: string[] } {
  for (const m of aux.matchAll(/\\newlabel\{([^}]*)\}/g)) {
    const key = m[1];
    if (key.endsWith("@cref")) continue;
    const outer = group(aux, m.index! + m[0].length);
    const num = outer && group(outer[0], 0);
    if (num && !into.labels.has(key)) into.labels.set(key, plain(num[0]));
  }
  for (const m of aux.matchAll(/\\bibcite\{([^}]*)\}/g)) {
    const g = group(aux, m.index! + m[0].length);
    if (!g) continue;
    // natbib writes {{1}{2020}{{Author}}{{}}}; plain BibTeX writes {1}.
    const first = group(g[0], 0);
    const v = plain(first ? first[0] : g[0]);
    if (v && !into.cites.has(m[1])) into.cites.set(m[1], v);
  }
  // biblatex: \abx@aux@number{refcontext}{key}{refsection}{sortingtemplate}{number}
  for (const m of aux.matchAll(/\\abx@aux@number\{[^}]*\}\{([^}]+)\}\{[^}]*\}\{[^}]*\}\{([^}]+)\}/g)) {
    if (!into.cites.has(m[1])) into.cites.set(m[1], m[2]);
  }
  readCompounds(aux, into);
  return { refs: into, inputs: [...aux.matchAll(/\\@input\{([^}]+\.aux)\}/g)].map((m) => m[1]) };
}

/**
 * Compound numbers (chemnum, and the series of Reactio Draw's \rcmpd) as `cmpd:<key>`
 * in `labels`:
 *   \chemnum@cmpd {key}{number}{…}{…}{…}{…}{separator}{…}   → cmpd:key = 2
 *   \chemnum@subcmpd {key}{sub}{count}{shown}             → cmpd:key.sub = 2a, 2.1 or 2-1
 *   \cmpdser@aux{series}{key}{shown}                       → cmpd:series:key = A
 */
function readCompounds(aux: string, into: Refs): void {
  const main = new Map<string, { num: string; sep: string }>();
  for (const m of aux.matchAll(/\\chemnum@cmpd\s*(?=\{)/g)) {
    const args: string[] = [];
    let at = m.index! + m[0].length;
    for (let n = 0; n < 7; n++) {
      const g = group(aux, at);
      if (!g) break;
      args.push(g[0]);
      at = g[1];
    }
    if (args.length < 2) continue;
    const key = args[0].trim(), num = plain(args[1]);
    if (!main.has(key)) main.set(key, { num, sep: plain(args[6] ?? "") });
    if (!into.labels.has("cmpd:" + key)) into.labels.set("cmpd:" + key, num);
  }
  for (const m of aux.matchAll(/\\chemnum@subcmpd\s*\{([^{}]*)\}\s*\{([^{}]*)\}\s*\{[^{}]*\}\s*(?=\{)/g)) {
    const g = group(aux, m.index! + m[0].length);
    const parent = main.get(m[1].trim());
    if (!g || !parent) continue;
    const key = `cmpd:${m[1].trim()}.${m[2].trim()}`;
    if (!into.labels.has(key)) into.labels.set(key, parent.num + parent.sep + plain(g[0]));
  }
  for (const m of aux.matchAll(/\\cmpdser@aux\{([^{}]*)\}\{([^{}]*)\}(?=\{)/g)) {
    const g = group(aux, m.index! + m[0].length);
    const key = `cmpd:${m[1].trim()}:${m[2].trim()}`;
    if (g && !into.labels.has(key)) into.labels.set(key, plain(g[0]));
  }
}

