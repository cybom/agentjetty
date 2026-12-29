import { fold } from "./types.ts";
import type { Example, Pipeline, Passage, Recipe } from "./types.ts";

const skip = new Set(
  "a an the to at for of my me is in this how what i on do you we our can and they or are was it be with that from please have your would about why which after before need one only when could another were has too day someone just still".split(
    " ",
  ),
);
const CJK = /[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]/u;
/** Sparse term vectors. Word features work with CJK bigrams. Hybrid adds character features for inflections. */
export function terms(text: string, mode: Pipeline["features"]): Map<string, number> {
  const out = new Map<string, number>();
  function add(term: string, weight = 1) {
    out.set(term, (out.get(term) ?? 0) + weight);
  }
  const normalized = fold(text).replace(
    /怎么|如何|怎么办|一直|请问|可以|我的|一个|需要|了|的|吗|一下/gu,
    " ",
  );
  for (const [word] of normalized.matchAll(
    /[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]+|[\p{L}\p{M}\p{N}]+/gu,
  )) {
    if (CJK.test(word)) {
      const chars = Array.from(word);
      chars.forEach((ch, i) => {
        add(ch, 0.17);
        if (i + 1 < chars.length) add(ch + chars[i + 1]);
        if (mode === "hybrid" && i + 2 < chars.length) add(ch + chars[i + 1] + chars[i + 2], 0.45);
      });
    } else if (!skip.has(word)) {
      add(word);
      if (mode === "hybrid" && word.length >= 4) {
        if (word.length > 4 && word.endsWith("s")) add(word.slice(0, -1), 0.8);
        if (word.length > 5 && word.endsWith("ed")) add(word.slice(0, -1), 0.75);
        if (word.length > 6 && word.endsWith("ing")) add(word.slice(0, -3), 0.6);
        const padded = "^" + word + "$";
        for (let i = 0; i < padded.length - 2; i++) add("~" + padded.slice(i, i + 3), 0.18);
      }
    }
  }
  return out;
}
export interface Hit<T> {
  item: T;
  score: number;
}
export class SparseIndex<T> {
  private mode: Pipeline["features"];
  private postings = new Map<string, [number, number][]>();
  private records: T[];
  private lengths: number[] = [];
  private mean = 0;
  constructor(records: T[], render: (item: T) => string, mode: Pipeline["features"]) {
    this.records = records;
    this.mode = mode;
    records.forEach((item, id) => {
      let length = 0;
      for (const [term, n] of terms(render(item), mode)) {
        const list = this.postings.get(term) ?? [];
        list.push([id, n]);
        this.postings.set(term, list);
        length += n;
      }
      this.lengths.push(length);
      this.mean += length;
    });
    this.mean = this.mean / records.length || 1;
  }
  rank(input: string, k: number, exclude?: (item: T) => boolean): Hit<T>[] {
    if (!k || !this.records.length) return [];
    const q = terms(input, this.mode);
    const scores = new Map<number, number>();
    let mass = 0;
    for (const [term, count] of q) {
      const matches = this.postings.get(term);
      if (!matches) continue;
      const weight =
        Math.log(1 + (this.records.length - matches.length + 0.5) / (matches.length + 0.5)) *
        Math.min(1, count);
      mass += weight;
      for (const [id, n] of matches) {
        const norm = 1.1 * (0.45 + (0.55 * this.lengths[id]) / this.mean);
        const component = (weight * n * 2.1) / (n + norm);
        scores.set(id, (scores.get(id) ?? 0) + component);
      }
    }
    return [...scores]
      .filter(([id]) => !exclude || !exclude(this.records[id]))
      .sort((a, b) => b[1] - a[1] || a[0] - b[0])
      .slice(0, k)
      .map(([id, score]) => ({
        item: this.records[id],
        score: Number((score / Math.max(0.001, mass)).toFixed(5)),
      }));
  }
}
function chunks(text: string): string[] {
  const blocks: string[] = [];
  let current = "";
  function flush() {
    if (current.trim()) blocks.push(current.trim());
    current = "";
  }
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) {
      flush();
      continue;
    }
    const pieces = line.match(/[^。！？.!?]+[。！？.!?]*|[。！？.!?]+/gu) ?? [];
    for (let piece of pieces) {
      if (current.length + piece.length > 460) flush();
      while (piece.length > 560) {
        blocks.push(piece.slice(0, 550).trim());
        piece = piece.slice(550);
      }
      current += piece;
    }
    current += "\n";
    if (current.length > 175) flush();
  }
  flush();
  return blocks;
}
export function prepareRecipe(recipe: Recipe) {
  const p = recipe.pipeline;
  const passages = p.sources.flatMap((s, i) =>
    chunks(s.text).map((text, j) => ({ id: "S" + (i + 1) + "." + (j + 1), title: s.title, text })),
  );
  const corpus = new SparseIndex(passages, (r) => r.title + " " + r.text, p.features);
  const labels = p.labels.map((l) => ({
    label: l.name,
    text: l.name + " " + l.description,
    example: false,
  }));
  const routeIndex = (examples: Example[]) =>
    new SparseIndex(
      [
        ...labels,
        ...(p.shots ? examples : []).map((r) => ({ label: r.expected, text: r.input, example: true })),
      ],
      (r) => r.text,
      p.features,
    );
  const route = routeIndex(recipe.examples);
  // During leave-one-out scoring the excluded item is removed before fitting the
  // example index. Even its vocabulary and document frequency stay out.
  const examples = new SparseIndex(recipe.examples, (row) => row.input, p.features);
  return (input: string, leaveOut = false) => {
    const relevant = corpus.rank(input, p.passages);
    const evidence: Passage[] = relevant.map(({ item, score }) => ({ ...item, score }));
    const held = leaveOut && recipe.examples.some((e) => fold(e.input) === fold(input));
    const train = held ? recipe.examples.filter((e) => fold(e.input) !== fold(input)) : recipe.examples;
    const lookup = held ? new SparseIndex(train, (e) => e.input, p.features) : examples;
    const nearest = lookup.rank(input, p.shots);
    const routing = new Map(p.labels.map((l) => [l.name, 0]));
    if (p.task === "route") {
      const profiles = held ? routeIndex(train) : route;
      const allowed = new Set(nearest.map((n) => n.item.input));
      let rank = 0;
      for (const hit of profiles.rank(input, p.labels.length + train.length)) {
        if (hit.item.example && !allowed.has(hit.item.text)) continue;
        const label = p.labels.find((l) => fold(l.name) === fold(hit.item.label));
        const weight = hit.item.example ? 1.05 / ++rank : 1.2;
        if (label) routing.set(label.name, (routing.get(label.name) ?? 0) + hit.score * weight);
      }
    }
    const ranking = Array.from(routing, ([label, score]) => ({
      label,
      score: Number(score.toFixed(4)),
    })).sort((a, b) => b.score - a.score);
    return { examples: nearest.map((h) => h.item as Example), evidence, ranking };
  };
}
export type Context = ReturnType<ReturnType<typeof prepareRecipe>>;
