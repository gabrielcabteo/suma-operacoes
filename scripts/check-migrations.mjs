// Confere se as migrações em supabase/migrations têm nome AAAAMMDDHHMMSS_nome.sql,
// versões únicas e em ordem. Roda no CI.
import { readdirSync } from 'node:fs';

const dir = new URL('../supabase/migrations/', import.meta.url);
const files = readdirSync(dir)
  .filter((f) => f.endsWith('.sql'))
  .sort();
const problems = [];
const seen = new Set();
for (const file of files) {
  const match = /^(\d{14})_[a-z0-9_]+\.sql$/.exec(file);
  if (!match) {
    problems.push(`${file}: use o formato AAAAMMDDHHMMSS_nome_em_minusculas.sql`);
    continue;
  }
  if (seen.has(match[1])) problems.push(`${file}: versão ${match[1]} repetida`);
  seen.add(match[1]);
}
const stray = readdirSync(new URL('../supabase/', import.meta.url)).filter((f) =>
  f.endsWith('.sql'),
);
for (const file of stray) problems.push(`supabase/${file}: mova para supabase/migrations/`);
if (problems.length) {
  console.error('Migrações com problema:\n- ' + problems.join('\n- '));
  process.exit(1);
}
console.log(`Migrações conferidas: ${files.length} arquivos em ordem.`);
