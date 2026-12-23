// Markdown flattening for clamped previews (the activity feed's comment snippets).
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
const exports={};
vm.runInNewContext(ts.transpileModule(readFileSync(new URL('../lib/markdown-preview.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports});
const {markdownPreview}=exports;
assert.equal(markdownPreview('## Noticed, not filed\n\nFirst paragraph.\n\nSecond paragraph.'),'Noticed, not filed: First paragraph. Second paragraph.','a heading leads in with a colon and blank lines collapse');
assert.equal(markdownPreview('# **Ready?**\n### Next steps: ###\nShip it.'),'Ready? Next steps: Ship it.','a heading that ends in punctuation gets no colon');
assert.equal(markdownPreview('#43 is merged.'),'#43 is merged.','an issue reference is not a heading');
assert.equal(markdownPreview('Options:\n- [ ] (a) approve\n- [x] (b) reject\n1. then merge\n> - quoted'),'Options: (a) approve (b) reject then merge quoted','list, task and quote markers drop');
assert.equal(markdownPreview('**Bold**, *it*, `code`, ~~old~~ and [the PR](https://example.com/pr) ![shot](attachment://b/s.png)'),'Bold, it, code, old and the PR','inline markers drop, links keep their text, images go');
assert.equal(markdownPreview('agent.session_stale and 2 * 3 * 4 stay as written'),'agent.session_stale and 2 * 3 * 4 stay as written','intraword underscores and spaced stars survive');
assert.equal(markdownPreview('**`*.ts` and `*.js`** call `__init__`'),'*.ts and *.js call __init__','code keeps its stars and underscores');
assert.equal(markdownPreview('Run:\n\n```sh\n# setup\nnpm ci\n```\n\n---\n\n* * *\n\nDone.'),'Run: # setup npm ci Done.','fences and rules drop, code keeps its content');
assert.equal(markdownPreview(''),'','no text, no preview');
console.log('PASS: markdown previews flatten headings, blocks, lists and inline markers into one line');
