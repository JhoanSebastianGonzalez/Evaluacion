# Portal Empresas

Aplicación cliente de demostración para consultar movimientos e inscribir cuentas destino. Usa datos sintéticos, una API simulada y dos pantallas; **no se conecta a un banco ni debe recibir datos reales**.

## Arranque

Requisitos: Docker con Compose v2. Desde la raíz:

```powershell
docker compose up --build -d --wait
```

Abre [https://localhost:8443](https://localhost:8443) y elige **Ingresar a la demostración** si no tienes una sesión iniciada. Nginx usa un certificado autofirmado de esta instancia local; acepta la advertencia solo en esa dirección para el demo. El simulador no se expone fuera de la red de Compose. Para detener todo: `docker compose down`.

## Recorrido de demostración

1. Abre **Movimientos**, con el rango inicial de octubre de 2026. La cuenta terminada en **4471** permite navegar y buscar entre 50.000 movimientos. La **9003** muestra el estado vacío. Busca por texto de al menos tres caracteres, por ejemplo `COM-0050000`.
2. Abre **Inscribir cuenta destino**. Usa solo ejemplos sintéticos. Abre «Entidad financiera» para ver el catálogo o escribe parte del nombre; selecciona directamente una sugerencia. Antes de enviar, recarga: el borrador de la misma sesión se recupera, excepto la clave dinámica.
3. Para simular la clave vigente, calcula el minuto UTC desde Unix epoch, aplica módulo 1.000.000 y rellena a seis cifras. En una terminal con Node:

   ```powershell
   node -p "String(Math.floor(Date.now()/60000)%1000000).padStart(6,'0')"
   ```

   Es un mecanismo de demostración, **no una credencial real**. Cambia por minuto, se usa una vez por minuto y sesión y tres errores de clave bloquean la inscripción simulada. Si cambia el minuto antes de enviar, calcula una clave nueva.
4. Usa **Salir** antes de ceder el navegador. El ingreso simulado emula el portal externo y no forma parte de los tres endpoints de negocio.

## Verificación

Desde la raíz, con Docker, PowerShell 7 y Node.js 24 con Corepack:

```powershell
pwsh -File ./scripts/Test.ps1
```

El comando agrupa las pruebas de backend, frontend y navegador. Levanta contenedores aislados y los retira al terminar; no reutiliza ni altera la sesión del demo. Usa `-NoBrowser` si solo quieres repetir las suites de Java y Angular. Consulta el resultado final y las limitaciones en [DECISIONES.md](DECISIONES.md). Una revisión automática de accesibilidad no certifica WCAG 2.2 AA; las mediciones locales tampoco prueban los umbrales en el equipo objetivo.

### Gestor de paquetes

Angular y la verificación de navegador usan la versión de pnpm fijada en sus respectivos manifiestos. Docker activa Corepack para el frontend; el comando de verificación usa Corepack en el equipo para Playwright. Se instala con el lockfile congelado y sin ejecutar scripts de instalación de dependencias.

Para trabajar solo con Angular desde `frontend/`:

```powershell
corepack pnpm install --frozen-lockfile --ignore-scripts
corepack pnpm test
corepack pnpm run build
```

### Escenarios del simulador

| Variable | Uso |
|---|---|
| `SIMULADOR_FECHA_HORA=2026-10-31T23:40:00-05:00` | Reproducir la ventana de cierre contable. |
| `SIMULADOR_CORE_NO_DISPONIBLE=true` | Simular HTTP 503 en movimientos. |
| `SIMULADOR_LATENCIA_MS=0` | Omitir la espera simulada para pruebas rápidas; no usar para medir experiencia con latencia representativa. |
| `PORTAL_PORT=8444` | Cambiar el puerto público del demo si 8443 está ocupado. |

Por ejemplo, en PowerShell usa `$env:SIMULADOR_FECHA_HORA = "2026-10-31T23:40:00-05:00"` antes de recrear: `docker compose up -d --force-recreate --wait`.

## Diagramas para revisión

- [Arquitectura interactiva (HTML)](docs/arquitectura.html): recorrido Angular → Nginx → Spring Boot, borrador en el navegador y estado en memoria del simulador.
- [Grafo de código (HTML)](docs/grafo-codigo.html): selección de recorridos y tabla filtrable de dependencias estáticas de Angular y Java, con enlaces relativos a los archivos.
- [Vista estática de arquitectura (SVG)](docs/arquitectura.svg): alternativa de lectura rápida.

Para usar las vistas HTML, clona o descarga **todo** el repositorio y abre los archivos desde `docs/` en el navegador. No necesitan Docker, Archify, CodeGraph ni conexión a internet. El grafo muestra dependencias de código, no un modelo de base de datos ni el tráfico HTTP. Ambos artefactos se basan en la revisión `610967f`; los avisos del visor embebido se conservan en [docs/licencias/archify](docs/licencias/archify/NOTICE).

## Dónde ampliar o diagnosticar

- `frontend/src/app/` separa funcionalidades y sesión transversal. El cliente solo recibe una página de resultados y conserva el token de acceso en memoria.
- `backend/src/main/java/` simula los tres endpoints con datos sintéticos y estado efímero; no requiere PostgreSQL, credenciales ni proveedores externos.
- [INCIDENTE.md](INCIDENTE.md): diagnóstico de la revocación.
- [RIESGOS.md](RIESGOS.md): mitigaciones, evidencia y límites.
- [GUIA-EXTENSION.md](GUIA-EXTENSION.md): agregar una nueva pantalla sin construirla en esta entrega.
