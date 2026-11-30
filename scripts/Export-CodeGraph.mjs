import { DatabaseSync } from 'node:sqlite';
import { writeFileSync } from 'node:fs';

function exportCodeGraph() {
  const [database, revision, output = 'docs/grafo-codigo.html'] = process.argv.slice(2);
  if (!database || !/^[a-f0-9]{40}$/i.test(revision ?? '')) {
    throw new Error('Uso: node scripts/Export-CodeGraph.mjs <índice de CodeGraph> <revisión Git completa> [HTML]');
  }

  const db = new DatabaseSync(database, { readOnly: true });
  const edges = db.prepare(`
    SELECT a.file_path AS origin, b.file_path AS target, e.kind, count(*) AS occurrences
    FROM edges e JOIN nodes a ON a.id=e.source JOIN nodes b ON b.id=e.target
    WHERE a.file_path <> b.file_path
      AND e.kind IN ('imports','calls','references','implements','instantiates')
    GROUP BY a.file_path, b.file_path, e.kind ORDER BY a.file_path, b.file_path, e.kind
  `).all();
  db.close();

  const isProductFile = (path) =>
    /^(frontend\/src\/app\/|backend\/src\/main\/)[A-Za-z0-9_./-]+\.(ts|java|properties)$/.test(path) &&
    !path.includes('/../') && !path.endsWith('.spec.ts');
  const relations = new Map();
  for (const edge of edges) {
    const origin = edge.origin.replaceAll('\\', '/');
    const target = edge.target.replaceAll('\\', '/');
    if (!isProductFile(origin) || !isProductFile(target)) continue;
    const key = origin + '\0' + target;
    if (!relations.has(key)) relations.set(key, { origin, target, kinds: [] });
    relations.get(key).kinds.push([edge.kind, edge.occurrences]);
  }
  if (!relations.size) throw new Error('El índice no contiene relaciones entre archivos del portal.');

  const frontend = 'frontend/src/app/';
  const backend = 'backend/src/main/java/co/bancoandino/portal/';
  const chains = [
    ['Angular · Movimientos', frontend + 'movimientos/presentation/movements-page.ts', frontend + 'movimientos/application/movement-list.ts', frontend + 'movimientos/application/movements.ts'],
    ['Angular · Inscripción', frontend + 'cuentas-destino/presentation/enrollment-page.ts', frontend + 'cuentas-destino/application/enrollment.ts', frontend + 'cuentas-destino/domain/destination.ts'],
    ['Spring · Movimientos', backend + 'movimientos/web/MovementController.java', backend + 'movimientos/application/MovementQuery.java', backend + 'movimientos/domain/MovementLedger.java'],
    ['Spring · Inscripción', backend + 'destinos/web/DestinationController.java', backend + 'destinos/application/DestinationService.java', backend + 'destinos/domain/DestinationForm.java'],
    ['Spring · Sesión', backend + 'sesion/web/SessionController.java', backend + 'sesion/application/SessionService.java'],
  ];
  const escape = (v) => String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  const describe = (v) => ({
    imports: 'importa', calls: 'llama', references: 'hace referencia',
    implements: 'implementa', instantiates: 'instancia',
  })[v] ?? v;
  const files = new Set([...relations.values()].flatMap(({origin,target}) => [origin,target]));
  const name = (path) => path.split('/').at(-1);
  const link = (path) => '../' + path;
  const traceSvg = chains.map(([label, ...paths], row) => {
    const y = 28 + row * 99;
    const nodes = paths.map((path, column) => {
      const x = 22 + column * 322;
      return `<a href="${escape(link(path))}" aria-label="${escape(path)}"><title>${escape(path)}</title><rect x="${x}" y="${y + 20}" width="258" height="43" rx="6"/><text x="${x + 13}" y="${y + 47}">${escape(name(path))}</text></a>`;
    });
    const connectors = paths.slice(1).map((target, index) => {
      const origin = paths[index];
      const edge = relations.get(origin + '\0' + target);
      if (!edge) throw new Error(`CodeGraph no respalda la relación ${origin} → ${target}`);
      const start = 286 + index * 322;
      const label = edge.kinds.some(([kind]) => kind === 'calls') ? 'llama' : 'usa';
      return `<line x1="${start}" y1="${y + 42}" x2="${start + 52}" y2="${y + 42}" marker-end="url(#flecha)"/><text class="edge-label" x="${start + 2}" y="${y + 32}">${label}</text>`;
    });
    return `<g class="${row < 2 ? 'angular' : 'spring'}"><text class="feature" x="22" y="${y}">${escape(label)}</text>${connectors.join('')}${nodes.join('')}</g>`;
  }).join('\n');
  const rows = [...relations.values()].map(({ origin, target, kinds }) =>
    `<tr><td><a href="${escape(link(origin))}">${escape(name(origin))}</a><small>${escape(origin)}</small></td>` +
    `<td><a href="${escape(link(target))}">${escape(name(target))}</a><small>${escape(target)}</small></td>` +
    `<td>${escape(kinds.map(([kind, count]) => `${describe(kind)} (${count})`).join(' · '))}</td></tr>`
  ).join('\n');
  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Portal Empresas · Grafo de código</title>
<style>
:root{font:16px/1.5 system-ui,sans-serif;color:#172936;background:#f4f7f6}
*{box-sizing:border-box}body{margin:0}main{max-width:70rem;margin:auto;padding:2rem clamp(1rem,4vw,2.5rem)}
h1{font-size:clamp(1.9rem,5vw,2.7rem);letter-spacing:-.025em;line-height:1.15;margin:.15rem 0}
h2{margin:0 0 .7rem}p{max-width:75ch;margin:.6rem 0 1rem}a{color:#105556}a:focus-visible,input:focus-visible{outline:3px solid #1772b0;outline-offset:3px}
header{margin-bottom:1.5rem}.meta{color:#39535f;font-size:.93rem}section{background:#fff;border:1px solid #cbdad5;border-radius:.7rem;margin:1rem 0;padding:1rem 1.1rem}
.diagram,.table{overflow-x:auto}svg{display:block;width:100%;min-width:660px;height:auto}svg text{fill:#172936;font:16px system-ui}
svg .feature{font-weight:700;font-size:18px}svg rect{fill:#edf7f7;stroke:#357472}svg .spring rect{fill:#f0f4ef;stroke:#526d52}
svg a:hover rect,svg a:focus-visible rect{stroke:#172936;stroke-width:2.5}svg line{stroke:#355b65;stroke-width:1.7}
svg .edge-label{font-size:12px;fill:#355b65}input{display:block;max-width:32rem;width:100%;font:inherit;padding:.5rem .65rem;border:1px solid #69847f;border-radius:.3rem;margin:.3rem 0}
table{border-collapse:collapse;width:100%;font-size:.91rem}th,td{text-align:left;vertical-align:top;padding:.55rem;border-bottom:1px solid #dce5e2}
th{background:#edf4f2}small{display:block;color:#39535f;overflow-wrap:anywhere}td:nth-child(-n+2){width:37%}
</style></head><body><main>
<header><p class="meta">Portal Empresas / Arquitectura</p><h1>Grafo de dependencias del código</h1>
<p>Las flechas van del archivo que usa otro al archivo utilizado. Muestran relaciones estáticas detectadas por CodeGraph, no el tráfico de red ni el orden completo de ejecución.</p>
<p class="meta">${files.size} archivos con relaciones · ${relations.size} pares dirigidos · Revisión <code>${escape(revision.slice(0, 7))}</code></p></header>
<section aria-labelledby="routes"><h2 id="routes">Cinco recorridos para revisar</h2>
<p>Selecciona un nodo para abrir el archivo correspondiente. El <a href="arquitectura.html">diagrama de arquitectura</a> explica por separado el salto entre el navegador, el proxy y la API.</p>
<div class="diagram" tabindex="0" aria-label="Grafo desplazable"><svg viewBox="0 0 950 505" role="group" aria-label="Dependencias destacadas de Angular y Spring">
<defs><marker id="flecha" markerWidth="7" markerHeight="8" refX="6" refY="4" orient="auto"><path d="M0 0 L7 4 L0 8 Z" fill="#355b65"/></marker></defs>
${traceSvg}</svg></div></section>
<section aria-labelledby="all"><h2 id="all">Relaciones verificables</h2>
<label for="filtrar">Filtra por archivo, carpeta o tipo de relación</label>
<input type="search" id="filtrar" placeholder="Por ejemplo, sesion">
<p id="total" role="status">${relations.size} pares de archivos.</p>
<div class="table" tabindex="0" aria-label="Tabla desplazable"><table><thead><tr><th scope="col">Origen</th><th scope="col">Destino</th><th scope="col">Indicios estáticos</th></tr></thead><tbody>${rows}</tbody></table></div></section>
<footer><p class="meta">Proyección de un índice local: se excluyen pruebas, herramientas, internals del índice y relaciones dentro del mismo archivo. Un vínculo ausente no demuestra que no exista una dependencia en tiempo de ejecución.</p></footer>
</main><script>
const filter=document.querySelector('#filtrar');
const rows=[...document.querySelectorAll('tbody tr')];
const status=document.querySelector('#total');
filter.addEventListener('input',()=>{const q=filter.value.trim().toLowerCase();let n=0;for(const row of rows){row.hidden=!row.textContent.toLowerCase().includes(q);if(!row.hidden)n++;}status.textContent=n+' pares de archivos.';});
</script></body></html>\n`;
  writeFileSync(output, html, 'utf8');
  console.log(`Exportados ${files.size} archivos y ${relations.size} pares dirigidos.`);
}

exportCodeGraph();
