/**
 * Flattens bead markdown into one line of prose for clamped previews (the
 * activity feed), where raw `##` / `**` markers and line breaks would use up the
 * few characters shown. The full text still renders as markdown in the detail
 * drawer (components/description-content).
 *
 * Headings stay as a "Heading:" lead-in, links keep their text and code keeps its
 * content as written. List and quote markers, images, fences and rules go.
 *
 * Some rules take quadratic time on long runs of unmatched markers, so callers
 * pass only as much text as the preview needs.
 */
/** A thematic break (`---`, `* * *`) or a table's separator row (`|---|:-:|`). */
const RULE = /^(?=.*-{3}|[*_])([\s|:-]+|[\s*]+|[\s_]+)$/;
const QUOTE = /^(\s*>)+/;
/** List markers, with any quote markers between them. */
const LIST = /^(\s*>|\s*([-*+]|\d+[.)])\s+)+/;

/** Drops inline markers from one block of text. */
function flattenInline(text: string): string {
  // Escaped characters, code and URLs are set aside so that the emphasis rules
  // cannot strip `*` or `_` from them.
  const kept: string[] = [];
  const setAside = (s: string) => `\0${kept.push(s) - 1}\0`;

  return text
    .replace(
      /\\([!-/:-@[-`{-~])|(?<!`)(`+)(?!`)(.*?[^`])\2(?!`)|<(https?:\/\/[^>\s]+)>/g,
      (_, escaped?: string, _ticks?: string, code?: string, url?: string) =>
        setAside(escaped ?? code?.replace(/^ (.+) $/, "$1") ?? url ?? ""),
    )
    .replace(/!\[[^\]]*\]\(([^()]|\([^()]*\))*\)/g, "")
    .replace(/\[(([^[\]]|\[[^\]]*\])*)\]\(([^()]|\([^()]*\))*\)/g, "$1")
    .replace(/https?:\/\/[^\s<\0]*[^\s<\0?!.,:;*_~'")]/g, (url) => setAside(url))
    .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, "$1")
    .replace(/(?<!\w)__(?=\S)(.+?)(?<=\S)__(?!\w)/g, "$1")
    .replace(/(?<![\w*])\*(?=[^\s*])(.+?)(?<=[^\s*])\*(?![\w*])/g, "$1")
    .replace(/(?<!\w)_(?=[^\s_])(.+?)(?<=[^\s_])_(?!\w)/g, "$1")
    .replace(/~~(?=\S)(.+?)(?<=\S)~~/g, "$1")
    .replace(/\0(\d+)\0/g, (_, i: string) => kept[Number(i)] ?? "");
}

export function markdownPreview(text: string): string {
  const blocks: { kind: "text" | "heading" | "code"; text: string }[] = [];
  let fence: string | null = null;
  let continues = false; // the next plain line belongs to the last block

  for (const raw of text.replace(/\0/g, "").split("\n")) {
    const unquoted = raw.replace(QUOTE, "").trim();
    if (fence) {
      const run: string | undefined = /^(`+|~+)$/.exec(unquoted)?.[1];
      if (run?.startsWith(fence)) fence = null;
      else blocks.push({ kind: "code", text: raw });
      continue;
    }
    if (!unquoted || RULE.test(unquoted)) {
      continues = false;
      continue;
    }
    const line = unquoted.replace(LIST, "").trim();
    const opening = /^(`{3,})[^`]*$|^(~{3,})/.exec(line);
    const heading = /^#{1,6}\s+(.*?)(\s+#+)?$/.exec(line);
    if (opening) {
      fence = opening[1] ?? opening[2];
      continues = false;
    } else if (heading) {
      blocks.push({ kind: "heading", text: heading[1] });
      continues = false;
    } else if (continues && line === unquoted) {
      blocks[blocks.length - 1].text += ` ${line}`;
    } else {
      blocks.push({ kind: "text", text: line.replace(/^\[[ xX]\]\s+/, "") });
      continues = true;
    }
  }

  return blocks
    .map(({ kind, text }, i) => {
      const flat = kind === "code" ? text : flattenInline(text).trim();
      const leadsIn = kind === "heading" && i < blocks.length - 1 && /[^.:;,!?…]$/.test(flat);
      return leadsIn ? `${flat}:` : flat;
    })
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}
