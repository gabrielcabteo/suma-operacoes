import type { Operation } from './operation-types';
export function monthRange(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw Error('Escolha um mês válido.');
  const [year, m] = month.split('-').map(Number);
  return [month + '-01', month + '-' + new Date(Date.UTC(year, m, 0)).getUTCDate()] as const;
}
export function photoName(path: string) {
  if (!/^[a-f0-9-]+\/[a-f0-9-]+\/[0-2]\.jpg$/i.test(path)) throw Error('Caminho de foto inválido.');
  return 'fotos/' + path;
}
const escape = (v: unknown) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
export function reportFiles(rows: Operation[], month: string) {
  const count = rows.reduce((n, r) => n + r.photos.length, 0);
  const csv =
    '\ufeff' +
    [
      [
        'ID',
        'Data',
        'Colaborador',
        'Equipe',
        'Rua',
        'Bairro',
        'Trecho',
        'Observações',
        'Arquivos das fotos',
      ],
      ...rows.map((r) => [
        r.id,
        r.date,
        r.name,
        r.team,
        r.street,
        r.neighborhood,
        r.segment,
        r.notes,
        r.photos.map(photoName).join(' | '),
      ]),
    ]
      .map((row) =>
        row
          .map(
            (v) =>
              '"' +
              String(v)
                .replace(/^[\s]*[=+@-]/, "'$&")
                .replaceAll('"', '""') +
              '"',
          )
          .join(';'),
      )
      .join('\r\n');
  const html = `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>SUMA • ${month}</title><style>body{font:16px Arial;color:#002332;max-width:1000px;margin:24px auto;padding:16px}article{border-top:1px solid #ccc;padding:20px 0;break-inside:avoid}img{max-width:30%;max-height:220px;object-fit:contain;margin:4px}p{white-space:pre-wrap}button{padding:12px;background:#005f24;color:white;border:0}@media print{button{display:none}}</style><h1>SUMA Brasil • Relatório ${month}</h1><p>${rows.length} operações · ${count} fotos · ${new Set(rows.map((r) => r.name.trim().toLowerCase())).size} nomes de colaboradores</p><p>Extraia todas as partes das fotos na mesma pasta deste relatório. Este arquivo pode ser aberto sem internet. Confira o recebimento de todas as partes antes de arquivar.</p><button onclick="window.print()">Imprimir / salvar PDF</button>${rows.map((r) => `<article><h2>${escape(r.street)}</h2><p>${escape(r.date)} · ${escape(r.name)} · ${escape(r.team)}\n${escape(r.neighborhood)} · ${escape(r.segment)}\n${escape(r.notes)}</p><small>ID: ${escape(r.id)}</small><div>${r.photos.map((p) => `<a href="${photoName(p)}"><img loading="lazy" src="${photoName(p)}" alt="Evidência de ${escape(r.street)}"></a>`).join('')}</div></article>`).join('')}</html>`;
  return [
    { name: 'relatorio.html', data: new TextEncoder().encode(html) },
    { name: 'registros.csv', data: new TextEncoder().encode(csv) },
    {
      name: 'registros.json',
      data: new TextEncoder().encode(
        JSON.stringify({ month, exportedAt: new Date().toISOString(), operations: rows }, null, 2),
      ),
    },
  ];
}
const table = Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
export function crc32(data: Uint8Array) {
  let crc = 0xffffffff;
  for (const b of data) crc = table[(crc ^ b) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
// Standard ZIP STORE: bounded batches avoid keeping a monthly photo archive in memory.
export function makeZip(files: { name: string; data: Uint8Array }[]) {
  const parts: BlobPart[] = [],
    central: Uint8Array[] = [];
  let offset = 0,
    centralSize = 0;
  for (const f of files) {
    const name = new TextEncoder().encode(f.name),
      crc = crc32(f.data);
    const local = new Uint8Array(30 + name.length),
      l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 20, true);
    l.setUint16(6, 0x800, true);
    l.setUint16(12, 33, true);
    l.setUint32(14, crc, true);
    l.setUint32(18, f.data.length, true);
    l.setUint32(22, f.data.length, true);
    l.setUint16(26, name.length, true);
    local.set(name, 30);
    const record = new Uint8Array(46 + name.length),
      c = new DataView(record.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x800, true);
    c.setUint16(14, 33, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, f.data.length, true);
    c.setUint32(24, f.data.length, true);
    c.setUint16(28, name.length, true);
    c.setUint32(42, offset, true);
    record.set(name, 46);
    parts.push(local as BlobPart, f.data as BlobPart);
    central.push(record);
    offset += local.length + f.data.length;
    centralSize += record.length;
  }
  const end = new Uint8Array(22),
    e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, centralSize, true);
  e.setUint32(16, offset, true);
  return new Blob([...parts, ...(central as BlobPart[]), end], { type: 'application/zip' });
}
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
