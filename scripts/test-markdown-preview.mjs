// Markdown flattening for clamped previews (Needs You cards, activity feed).
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const exports={};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../lib/markdown-preview.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports});
const {markdownPreview}=exports;
assert.equal(markdownPreview('## Context\n\nFirst paragraph.\n\nSecond paragraph.'),'First paragraph. Second paragraph.','headings drop and blank lines collapse');
assert.equal(markdownPreview('Options:\n- [ ] (a) approve\n- [x] (b) reject\n1. then merge\n> quoted'),'Options: (a) approve (b) reject then merge quoted','list, task and quote markers drop');
assert.equal(markdownPreview('**Bold**, *it*, `code`, ~~old~~ and [the PR](https://example.com/pr) ![shot](attachment://b/s.png)'),'Bold, it, code, old and the PR','inline markers drop, links keep their text, images go');
assert.equal(markdownPreview('agent.session_stale and 2 * 3 * 4 stay as written'),'agent.session_stale and 2 * 3 * 4 stay as written','intraword underscores and spaced stars survive');
assert.equal(markdownPreview('Run:\n\n```ts\nconst a = 1;\n```\n\n---\n\nDone.'),'Run: const a = 1; Done.','fences and rules drop, code keeps its content');
console.log('PASS: markdown previews flatten headings, blocks, lists and inline markers into one line');
