/**
 * Flattens bead markdown into one line of prose for clamped previews (the
 * activity feed), where raw `##` / `**` markers and line breaks would use up the
 * few characters shown. The full text still renders as markdown in the detail
 * drawer (components/description-content).
 *
 * Headings stay as a "Heading:" lead-in, links keep their text and code keeps its
 * content as written. List and quote markers, images, fences and rules go.
 */
const FENCE = /^\s*(```|~~~)/;
/** A thematic break (`---`, `* * *`) or a table's separator row (`|---|:-:|`). */
const RULE = /^(?=.*-{3}|[*_])([\s|:-]+|[\s*]+|[\s_]+)$/;

export function markdownPreview(text: string): string {
  // Code is set aside so that the inline rules cannot strip `*` or `_` from it.
  const code: string[] = [];
  const setAside = (s: string) => `\0${code.push(s) - 1}\0`;

  const lines: string[] = [];
  let inFence = false;
  for (const raw of text.split("\n")) {
    if (FENCE.test(raw)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      lines.push(setAside(raw));
      continue;
    }
    const line = raw.replace(/^\s*(>\s?)*/, "").trim();
    if (!line || RULE.test(line)) continue;
    const heading = /^#{1,6}\s+(.*?)(\s+#+)?$/.exec(line);
    if (heading) lines.push(/[.:;,!?…][*_`~]*$/.test(heading[1]) ? heading[1] : `${heading[1]}:`);
    else lines.push(line.replace(/^([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/, ""));
  }

  return lines
    .join(" ")
    .replace(/(`+)([^`]+)\1/g, (_, _ticks, content: string) => setAside(content))
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<(https?:\/\/[^>\s]+)>/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(^|\W)__(.+?)__(?!\w)/g, "$1$2")
    .replace(/(^|[^\w*])\*(?=\S)([^*]+?)\*(?!\w)/g, "$1$2")
    .replace(/(^|\W)_(?=\S)([^_]+?)_(?!\w)/g, "$1$2")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/\0(\d+)\0/g, (_, i: string) => code[Number(i)] ?? "")
    .replace(/\s+/g, " ")
    .trim();
}
