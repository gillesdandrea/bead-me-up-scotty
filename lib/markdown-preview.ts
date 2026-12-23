/**
 * Flattens bead markdown into one line of prose for clamped previews (Needs You
 * cards, the activity feed). Rendered as-is, blank lines and list breaks eat the
 * clamp and raw `##` / `**` markers show. The full text still renders as
 * markdown in the detail drawer (components/description-content).
 *
 * Headings, images, fences and rules are dropped; links keep their text, code
 * keeps its content, list and quote markers go.
 */
const DROPPED_LINE = /^\s*(#{1,6}(\s|$)|```|~~~|[\s|:-]*-{3,}[\s|:-]*$|([*_])(\s*\3){2,}\s*$)/;

export function markdownPreview(text: string): string {
  return text
    .split("\n")
    .filter((line) => !DROPPED_LINE.test(line))
    .map((line) => line.replace(/^\s*(>\s?)*/, "").replace(/^\s*([-*+]|\d+[.)])\s+(\[[ xX]\]\s+)?/, ""))
    .join(" ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<(https?:\/\/[^>\s]+)>/g, "$1")
    .replace(/`+([^`]+)`+/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(^|\W)__(.+?)__(?!\w)/g, "$1$2")
    .replace(/(^|[^\w*])\*(?=\S)([^*]+?)\*(?!\w)/g, "$1$2")
    .replace(/(^|\W)_(?=\S)([^_]+?)_(?!\w)/g, "$1$2")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}
