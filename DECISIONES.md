# Registro de decisiones — DS-FE-20261119-qg6y

Inicio: 14:20:05 · Fin de la Parte 1: 14:36:46 · Fin: 15:27:28
30/11/2026, hora de Bogotá (UTC−05:00).

## Supuestos

| # | Supuesto | Por qué lo asumí | Qué cambiaría si es falso |
|---|---|---|---|
| S-01 | El simulador representa una sola empresa y el ingreso existe fuera de las dos pantallas del producto. | El escenario suministra cuentas de una empresa y un contrato de renovación, no el contrato de ingreso real. | Integrar las identidades y permisos reales; retirar el acceso de demostración. |
| S-02 | Para interpolar fechas mostramos segundos completos, truncados después de interpolar. | La interpolación con ambos extremos y la fórmula reproducen las primeras filas del ejemplo, incluido 850.000,00 para n=50.000. | Si se requiere precisión subsegundo, conservarla en el contrato sin cambiar el orden. |
| S-03 | Lo escrito sobre los movimientos de nómina fija el total, pero no define su fórmula ni su distribución. | No se suministra una tabla de nómina; no corresponde copiar transacciones reales. | Reemplazar la serie sintética de nómina por el fixture aprobado y mantener las pruebas de conteo y corte. |
| S-04 | El borrador se recupera en la misma pestaña y sesión; la clave dinámica se vuelve a digitar. | Equipo compartido y clave de un solo uso de 60 s. Una sesión nueva no hereda el borrador de otra. | Una recuperación entre dispositivos requeriría un servicio de borradores autenticado y controles adicionales. |
| S-05 | El día de negocio inicial es el 31/10/2026 en UTC−05; el tiempo de sesión y clave dinámica usa el reloj de ejecución. | Permite reproducir los datos sin alargar artificialmente credenciales. | Conectar fecha y cierre al calendario real de operación, no a la zona del navegador. |
| S-06 | Los objetivos de latencia y memoria requieren medición en un equipo equivalente al especificado. | El entorno local no es necesariamente el del cliente. | Repetir las mismas pruebas en el equipo objetivo y reportar distribución de tiempos y memoria total de pestaña. |

## Decisiones

### D-01 Angular y TypeScript
- **Tema:** stack.
- **Contexto:** dos pantallas con formulario tipado, flujos de eventos y pruebas.
- **Alternativas consideradas:** Angular ofrece formularios y DI en un conjunto coherente, con costo de arranque y APIs; React permitiría ensamblar una solución ligera, con más selección e integración de piezas.
- **Decisión:** Angular con TypeScript estricto.
- **Por qué:** el tipado en el límite HTTP y los formularios estructurados ayudan a cubrir el contrato dentro del tiempo disponible.
- **Consecuencias y trade-offs:** más estructura que una SPA trivial, sin gestor de estado global adicional.
- **Dónde se ve:** `frontend/package.json`, `frontend/src/app/`.

### D-02 Límites por funcionalidad
- **Tema:** arquitectura.
- **Contexto:** movimientos y cuentas destino cambian por motivos distintos, pero comparten sesión.
- **Alternativas consideradas:** carpetas globales por tipo simplifican un inicio mínimo, pero dispersan una funcionalidad; módulos autónomos por funcionalidad colocan juntas sus pruebas y límites, a cambio de definir composición.
- **Decisión:** feature-first; UI, aplicación y acceso a datos por responsabilidad; dominio puro explícito en inscripción para catálogo y validaciones. Sesión transversal con contrato acotado. TS, HTML y SCSS externos.
- **Por qué:** la vista no necesita conocer transporte, cookie ni almacenamiento.
- **Consecuencias y trade-offs:** aislar comportamientos sin crear capas vacías ni esconder dependencias.
- **Dónde se ve:** `frontend/src/app/` y `backend/src/main/java/`.

### D-03 La API corre fuera de la SPA, pero sigue siendo un simulador
- **Tema:** tecnología y datos.
- **Contexto:** hay cookies HttpOnly, latencia, errores, paginación y rotación.
- **Alternativas consideradas:** interceptar en el navegador reduce infraestructura, pero no comprueba cookies reales en HTTP; Spring Boot en memoria comprueba el contrato de navegador, pero requiere otro contenedor; PostgreSQL agrega durabilidad, pero no se pide persistencia entre reinicios.
- **Decisión:** Spring MVC, Java 21 y datos sintéticos en memoria.
- **Por qué:** mantiene verificables los tres endpoints HTTP, sin operar con un proveedor ni una base bancaria.
- **Consecuencias y trade-offs:** se pierde el estado al reiniciar el simulador; no es escalable horizontalmente tal cual.
- **Dónde se ve:** `backend/` y `compose.yaml`.

### D-04 Mismo origen HTTPS local
- **Tema:** operación y seguridad.
- **Contexto:** la renovación debe usar una cookie Secure/HttpOnly/Strict; el borrador usa Web Crypto.
- **Alternativas consideradas:** dos orígenes con CORS facilitan desarrollo, pero introducen configuración y viajes distintos de cookies; Nginx con TLS local requiere aceptar un certificado de demo, pero mantiene un solo origen.
- **Decisión:** Nginx sirve Angular y dirige `/api/` y el ingreso ficticio al simulador, con puerto enlazado a loopback.
- **Por qué:** probar la semántica del navegador sin tratar el acceso de demostración como IdP.
- **Consecuencias y trade-offs:** certificado local, no apto para producción; no desplegar nube.
- **Dónde se ve:** `compose.yaml`, `frontend/nginx*` y README.

### D-05 Páginas del servidor, no miles de filas en el DOM
- **Tema:** rendimiento.
- **Contexto:** 50.000 movimientos, 4 GB de RAM, primera vista en menos de 2 s y latencia por solicitud independiente del tamaño de página.
- **Alternativas consideradas:** descargar el universo y virtualizar reduce DOM, pero cuesta red y memoria; paginar y filtrar en API limita red/render, pero los usuarios navegan por páginas; precargar múltiples páginas reduce algunas esperas, a cambio de presión sobre el límite de cuatro solicitudes.
- **Decisión:** paginación y filtro de servidor; no precargar.
- **Por qué:** entrega primeras filas sin multiplicar solicitudes y mantiene una tabla semántica.
- **Consecuencias y trade-offs:** las páginas posteriores requieren red; una consulta amplia sigue incurriendo en costo en el simulador.
- **Dónde se ve:** funcionalidad de movimientos y su simulador.

### D-06 Buscar solo lo vigente
- **Tema:** patrón y rendimiento.
- **Contexto:** escribir o cambiar de cuenta puede producir resultados tardíos y 429.
- **Alternativas consideradas:** encolar cada pulsación evita cancelación, pero muestra resultados obsoletos; debounce y sustitución de la búsqueda anterior descartan trabajo obsoleto, pero introducen una espera corta deliberada.
- **Decisión:** mínimo tres caracteres, debounce, no aplicar respuestas anteriores y reintento acotado de lecturas según Retry-After.
- **Por qué:** conserva la coherencia entre filtros y filas sin refresco periódico fuera de pantalla.
- **Consecuencias y trade-offs:** el servidor puede terminar trabajo ya iniciado; el límite por sesión sigue siendo necesario.
- **Dónde se ve:** aplicación de movimientos, cliente HTTP y pruebas de componentes.

### D-07 Vacío no significa cierre contable
- **Tema:** diseño y datos.
- **Contexto:** un resultado sin filas durante cierre es semánticamente distinto de una cuenta sin movimientos.
- **Alternativas consideradas:** un solo mensaje es simple, pero puede inducir una conciliación errónea; mostrar corte y disponibilidad requiere un estado adicional, pero explica cuándo consultar.
- **Decisión:** tratar el corte como metadato independiente del número de resultados.
- **Por qué:** tesorería necesita saber hasta qué instante puede confiar en la información.
- **Consecuencias y trade-offs:** más casos de interfaz que probar; no inferir el cierre con el reloj del navegador.
- **Dónde se ve:** pantalla y modelo de movimientos.

### D-08 Una sola renovación en curso
- **Tema:** seguridad y patrón.
- **Contexto:** cuatro 401 pueden reutilizar la misma cookie rotativa y revocar la familia.
- **Alternativas consideradas:** renovar por petición es simple, pero reproduce la causa raíz; compartir la renovación evita la carrera dentro de la aplicación, pero acopla temporalmente las peticiones; renovar periódicamente añade tráfico y puede prolongar una sesión inactiva sin necesidad.
- **Decisión:** compartir la renovación; repetir como máximo una vez, y solo cuando el error representa expiración de acceso. Acceso en memoria fuera del almacenamiento persistente.
- **Por qué:** conserva el contrato de rotación y evita bucles.
- **Consecuencias y trade-offs:** fallos de renovación tienen tratamiento terminal o recuperable según su clase; verificar qué cubre la coordinación entre pestañas.
- **Dónde se ve:** capa de sesión y `INCIDENTE.md`.

### D-09 Borrador ligado a la sesión
- **Tema:** seguridad.
- **Contexto:** recuperar al recargar sin revelar datos en equipos compartidos.
- **Alternativas consideradas:** memoria evita residuos, pero no resiste recarga; almacenamiento en texto plano recupera, pero expone campos; cifrado de sesión permite recarga sin dejar los campos legibles en el almacenamiento; un servicio real de borradores agregaría contrato, permisos y retención.
- **Decisión:** cifrar únicamente el borrador permitido por la política de sesión; no incluir OTP ni tokens; invalidar al terminar o perder la sesión.
- **Por qué:** desacopla recuperación del formulario de la persistencia del simulador.
- **Consecuencias y trade-offs:** proteger frente a acceso local posterior sin una sesión válida no equivale a proteger frente a un script de mismo origen activo. No usar este mecanismo de demo como control bancario de producción.
- **Dónde se ve:** funcionalidad de inscripción, capa de sesión y `RIESGOS.md`.

### D-10 Una intención, una inscripción
- **Tema:** datos y seguridad.
- **Contexto:** la respuesta puede perderse después de aceptar la inscripción.
- **Alternativas consideradas:** deshabilitar el botón evita dobles clics pero no reintentos de red; identidad de cuenta sola mezcla duplicado de negocio con reenvío; una clave de idempotencia cubre la misma intención y requiere estado en el servidor.
- **Decisión:** conservar la clave para el mismo intento y devoluciones repetidas, sin repetir automáticamente escrituras no acotadas.
- **Por qué:** diferencia el replay de una nueva inscripción que debe recibir 409.
- **Consecuencias y trade-offs:** alcance de la clave y almacenamiento son de demostración; reiniciar el mock pierde la garantía histórica.
- **Dónde se ve:** API de inscripción y pruebas de idempotencia.

### D-11 Controles semánticos y poco JavaScript visual
- **Tema:** diseño.
- **Contexto:** teclado, lectores de pantalla y equipos modestos.
- **Alternativas consideradas:** una biblioteca rica acelera algunos widgets, pero agrega peso y semántica que hay que verificar; controles nativos y mejoras puntuales reducen complejidad, aunque el catálogo necesita un control especializado para filtrar y elegir en el mismo lugar.
- **Decisión:** HTML semántico, mensajes por campo, foco visible, tabla y navegación accesibles, estilo sobrio sin activos de terceros.
- **Por qué:** no se solicita un diseño de alta fidelidad; sí navegar, entender errores y completar las tareas.
- **Consecuencias y trade-offs:** una revisión automática no equivale a certificar WCAG 2.2 AA ni reemplaza lectores de pantalla.
- **Dónde se ve:** plantillas, estilos y verificación de navegadores.

### D-12 Verificación en capas
- **Tema:** pruebas.
- **Contexto:** los fallos aquí pueden pertenecer a reglas, interfaz o al navegador real.
- **Alternativas consideradas:** pruebas unitarias solamente son rápidas, pero eluden cookies, proxy y foco; solo punta a punta cubre integración, pero vuelve lento depurar reglas; combinar ambas da evidencia complementaria con más mantenimiento.
- **Decisión:** pruebas de componentes/estado, pruebas del simulador y automatización de navegador con accesibilidad y mediciones.
- **Por qué:** permite distinguir lógica, contrato y experiencia.
- **Consecuencias y trade-offs:** reportar entorno y alcance real de las mediciones, no afirmar conformidad o desempeño no testeado.
- **Dónde se ve:** `scripts/`, `verification/`, pruebas junto a las funcionalidades y README.

### D-13 Separar reloj de la simulación y reloj de sesión
- **Tema:** datos y pruebas.
- **Contexto:** los movimientos pertenecen a octubre de 2026; los tokens y la clave dinámica se vencen mientras la persona usa el demo.
- **Alternativas consideradas:** fijar todo a la fecha del caso simplifica fixtures pero nunca reproduce expiración; usar siempre la hora actual permite expiración pero hace irrepetible el corte de octubre.
- **Decisión:** reloj de escenario configurable para consulta y cierre; reloj de ejecución para vigencia, inactividad y clave dinámica.
- **Por qué:** permite probar la ventana de cierre sin desactivar la seguridad temporal.
- **Consecuencias y trade-offs:** el reloj de simulación no pretende ser una fuente de producción; el código de demo puede cambiar en el límite del minuto.
- **Dónde se ve:** `MovementQuery`, `SessionService`, `DestinationService` y las variables de Compose.

### D-14 Cambio de turno explícito
- **Tema:** seguridad y operación.
- **Contexto:** el navegador puede quedar abierto después del turno.
- **Alternativas consideradas:** esperar vencimiento deja una ventana de uso del turno anterior; exigir cerrar toda ventana es difícil de garantizar; terminar la sesión explícitamente es más claro, pero depende de una acción del usuario.
- **Decisión:** proporcionar una salida visible que limpia los datos locales y pide revocar la familia simulada. Renovar solo al necesitar una credencial, sin refresco de fondo desde movimientos.
- **Por qué:** no confundir una recarga autorizada con una nueva identidad.
- **Consecuencias y trade-offs:** una sesión activa abandonada no transfiere el control por sí sola; en producción se requiere política corporativa de terminal compartida.
- **Dónde se ve:** shell, gestión de sesión y acceso de demostración.

### D-15 No incorporar analítica a la demostración
- **Tema:** seguridad.
- **Contexto:** el portal real incluye un tercero que podría ver eventos y DOM, incluso si no puede leer una cookie HttpOnly.
- **Alternativas consideradas:** permitir el script facilita medición pero aumenta superficie de confianza; excluirlo en el demo aísla las pruebas, pero no demuestra integración con el canal real; aislarlo en origen separado requiere diseñar el contrato de telemetría.
- **Decisión:** solo activos y conexiones del mismo origen en el demo; sin enviar campos, tokens ni eventos sensibles. Si se incorpora en el banco, revisar aislamiento y permitir solo eventos mínimos.
- **Por qué:** una CSP no quita privilegios de lectura a un script ejecutado en la página.
- **Consecuencias y trade-offs:** la política de demo bloquea el script real y debe revisarse antes de integrarlo; se conservan estilos inline autorizados por la política local, no scripts inline.
- **Dónde se ve:** `frontend/nginx.conf` y `RIESGOS.md`.

### D-16 Generación de datos y tratamiento del dinero
- **Tema:** datos.
- **Contexto:** hay que reproducir 50.000 movimientos, referencias y fechas sin datos reales; el contrato entrega el monto como texto decimal.
- **Alternativas consideradas:** un archivo estático facilita inspección, pero añade volumen y duplicación; una serie determinista permite reproducir y filtrar, a cambio de fijar fórmula y límites; convertir montos a flotante para cálculos sería innecesario para esta lectura.
- **Decisión:** generar la serie sintética por índice y preservar la cadena decimal en el contrato; presentarla en formato colombiano.
- **Por qué:** coincide con el ejemplo, no depende de red externa y conserva el significado del monto.
- **Consecuencias y trade-offs:** los movimientos de nómina son representativos, no una copia de un sistema productivo.
- **Dónde se ve:** `MovementLedger`, mapeo de la consulta y vista de movimientos.


### D-17 Buscar y seleccionar entidad en un solo campo
- **Tema:** diseño y accesibilidad.
- **Contexto:** mostrar solo un recuento en un campo y la lista en otro ocultaba las opciones disponibles y obligaba a descubrir dónde confirmar.
- **Alternativas consideradas:** campo de búsqueda más select conserva semántica nativa, pero divide la tarea; select único muestra el catálogo, pero su búsqueda nativa no garantiza coincidencias por texto intermedio; un autocompletado editable combina ambos, a cambio de implementar y verificar teclado y foco.
- **Decisión:** abrir las 12 opciones desde el mismo campo, filtrar por parte del nombre sin tildes y confirmar solo una opción del catálogo.
- **Por qué:** reduce el cambio de foco y mantiene el código de entidad, no el texto libre, como dato de inscripción.
- **Consecuencias y trade-offs:** la lista necesita manejo específico de flechas, Enter, Escape y anuncios. Tras recargar se recupera el nombre correspondiente al código de la sesión.
- **Dónde se ve:** funcionalidad cuentas-destino y sus pruebas de componente y navegador.

### D-18 pnpm fijado y sin scripts de instalación

- **Tema:** stack y seguridad.
- **Contexto:** el frontend y la prueba de navegador deben instalar el mismo árbol de dependencias en el equipo y en Docker, sin ejecutar scripts de dependencias durante la instalación.
- **Alternativas consideradas:** conservar npm con lockfile mantiene el flujo anterior pero no la herramienta escogida para la entrega; migrar a pnpm con versión fija y lockfiles congelados hace explícito el flujo, a cambio de requerir Corepack.
- **Decisión:** usar pnpm 11.2.2 en Angular y Playwright, importar los lockfiles anteriores, congelar los lockfiles nuevos y pasar `--ignore-scripts` en las instalaciones automatizadas.
- **Por qué:** evita cambios de resolución en builds repetidos y la ejecución automática de scripts de dependencias; el gestor no sustituye revisar dependencias ni aplicar parches.
- **Consecuencias y trade-offs:** una dependencia que necesite un script de instalación requeriría una decisión explícita; el primer build debe obtener la versión fijada y las dependencias.
- **Dónde se ve:** `frontend/package.json`, `frontend/pnpm-lock.yaml`, `frontend/Dockerfile`, `verification/pnpm-lock.yaml` y `scripts/Test.ps1`.

### D-19 Diagramas portátiles separados de la ejecución

- **Tema:** documentación y operación.
- **Contexto:** el evaluador necesita seguir tanto el flujo de ejecución como las dependencias del código sin instalar herramientas extra.
- **Alternativas consideradas:** documentar solo con texto reduce archivos, pero cuesta ubicar el recorrido; adjuntar el índice de trabajo de CodeGraph exige la herramienta y añade estado interno; exportar vistas autocontenidas facilita la revisión, pero requiere regenerarlas cuando cambien los límites.
- **Decisión:** entregar la vista de arquitectura de Archify en HTML y SVG y una proyección filtrable de relaciones estáticas de CodeGraph en HTML.
- **Por qué:** distingue comunicación entre procesos de las relaciones entre archivos, con enlaces verificables y sin dependencias de ejecución.
- **Consecuencias y trade-offs:** las vistas representan la revisión indicada; el grafo no prueba llamadas dinámicas ni el comportamiento de red.
- **Dónde se ve:** `docs/`, `scripts/Export-CodeGraph.mjs` y el README.

## Lo que dejé fuera y por qué

Backend bancario real, base durable, proveedor de identidad real, despliegue en nube, integración del script de analítica y pantalla de detalle. No tienen que estar implementados para las dos pantallas evaluadas. La extensión de detalle está descrita en `GUIA-EXTENSION.md`.

## Qué probé y qué faltó

La ejecución integral del 30/11/2026 se hizo desde un clon limpio de la entrega, con pnpm y código de salida 0. Se ejecutó `pwsh -File ./scripts/Test.ps1 -SkipBrowserInstall` porque los navegadores estaban instalados. El smoke confirmó el contrato HTTP por HTTPS. Las vistas de arquitectura y dependencias se abrieron sin red: se verificaron el filtro y los enlaces relativos de los 59 pares del grafo.

| Requisito | Verificación observada |
|---|---|
| API y sesión | **10/10 Java**: contrato HTTP, cookie/rotación, límite 429, repetición idempotente, generación/corte y vencimiento. Smoke HTTPS: renovación, 50.000, cuenta vacía y 403. |
| Pantallas y reglas del cliente | **29/29 Angular** en 7 suites: estados y consulta vigente, paginación, Retry-After, catálogo/autocompletado, validación, renovación compartida, cifrado/recarga sin OTP, aislamiento y manejo de reintentos. |
| Navegadores | **6/6 Playwright**, dos por motor: primera, segunda y última página (última por API), búsqueda del registro más antiguo, vacío, recuperación de borrador cifrado, atributos de cookie y envío por teclado con HTTP 201. |
| Accesibilidad automática | Axe reportó **0 violaciones** de las reglas WCAG seleccionadas en resultados, vacío, formulario inicial, selector abierto y recibo, en los tres motores. No equivale a conformidad WCAG 2.2 AA. |
| Escenarios adicionales | En Chrome se verificó el error HTTP 503 visible y reintento por teclado; cierre a las 23:40 con corte al día anterior y aviso de disponibilidad a las 00:30. |

### Medición de la vista con 50.000 movimientos

Arranque HTTPS local, configuración de latencia representativa del simulador, navegador a 1366 × 768. Los tiempos son una muestra por motor: desde la navegación a `/ingreso` hasta la primera fila visible, y desde el comienzo de la escritura del texto buscado hasta su resultado. El DOM inicial contiene 100 filas.

| Motor probado | Primera fila | Resultado de búsqueda | Heap JavaScript usado |
|---|---:|---:|---:|
| Chrome 157.0.8103.81 | 752 ms | 1.380 ms | 5,52 MiB |
| Edge 158.0.4370.45 | 803 ms | 1.380 ms | 5,52 MiB |
| Firefox 153.0 (Playwright) | 1.341 ms | 1.382 ms | No disponible en este método |

No se observaron entradas Long Task en Chrome/Edge en la ventana medida; Firefox no expone esa API. El anexo JSON de cada prueba se genera en `verification/test-results/*/rendimiento-local.json`. El bundle inicial del build Docker fue **299,10 kB sin comprimir** y **85,44 kB de transferencia estimada por Angular**, no un valor medido en red.

**No se verificaron** los objetivos en el equipo bancario de 4 GB (el host local tenía 31,6 GiB y un Ryzen 7 9700X), la memoria total de la pestaña, el límite de 200 ms en todas las interacciones, las dos últimas versiones de cada navegador ni lectores de pantalla reales. Las pruebas verifican los motores y versiones indicados; la validación del entorno objetivo sigue abierta.

## Si tuviera más tiempo

Ensayar roles y cierre explícito de turno con el portal de identidad real, medir en hardware objetivo, hacer recorridos con lectores de pantalla y validar el aislamiento de analítica con el área de seguridad.
