// Finds code swallowed by an inline comment: a `//` followed later on the same line by something that parses as a statement.
// Usage: node tools/lint-comments.mjs   (exit code 1 when anything is found). GLSL inside template strings is checked too.
import fs from 'node:fs'; import path from 'node:path';
const files = []; const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.m?js$/.test(e.name)) files.push(p); } };
['src', 'server', 'tools', 'tests'].forEach(walk);
const CODE = [/\b(for|if|while)\s*\(.*[;)].*[{;=]/, /\b(const|let|var)\s+[\w$[{]+.*=/, /(&&|\|\||\+|-|\*|\/)=\s*[\w(]/, /[\w$\])]\s=\s[^=].*;\s*$/, /^\s*[\w$.]+\(.*\);\s*$/, /;\s*[\w$.[\]]+\s*=\s/, /;\s*[\w$.]+\([^)]*\);/, /\breturn\b.*;\s*\}?\s*$/, /[;}]\s*\}\s*$/];
let n = 0;
for (const f of files) fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => {
  const m = /(^|[\s;,{}()])\/\/(?!\/)(.*)$/.exec(l); if (!m || f.endsWith('lint-comments.mjs')) return;
  if (/^\s*$/.test(l.slice(0, m.index))) return; // a comment on its own line
  if (CODE.some((r) => r.test(m[2]))) { n++; console.log(`${f}:${i + 1}: //${m[2].slice(0, 230)}`); }
});
console.log(n ? `${n} suspicious` : 'clean'); process.exit(n ? 1 : 0);
