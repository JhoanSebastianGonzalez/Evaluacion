# Riesgos técnicos

Probabilidad e impacto estimados cualitativamente para este escenario. No representan métricas de un despliegue real.

| Riesgo | Prob. | Impacto | Mitigación y verificación |
|---|---|---|---|
| Carrera al rotar la cookie y revocación | Alta | Alto | Renovación compartida, reintento único; prueba varios 401 en paralelo. Considerar coordinación entre pestañas y sus límites de compatibilidad. |
| Borrador o identidad visibles al siguiente turno | Alta | Alto | Cifrar el borrador y ligarlo a la sesión; limpiar al salir/caducar/guardar; no persistir clave dinámica ni credenciales. Probar recarga y nuevo ingreso. |
| Script de analítica con acceso a datos de la sesión | Media | Alto | No cargarlo en el demo; CSP restrictiva y sin campos sensibles en telemetría. CSP no aísla un script permitido: en producción revisar proveedor y aislarlo de las pantallas sensibles o mediante iframe de origen separado con eventos mínimos. |
| Repetición de una inscripción por transporte incierto | Media | Alto | Una clave de idempotencia por intención; conservarla para reintentar el mismo cuerpo. No reintentar escrituras de forma genérica. El estado del simulador no sobrevive a un reinicio. |
| Respuestas fuera de orden o 429 | Alta | Medio | Debounce, consulta vigente única en la vista, cancelación y reintento acotado de lectura que respeta `Retry-After`. La cancelación del cliente no garantiza que el servidor abandone el trabajo ya iniciado. |
| 50.000 movimientos saturan DOM, heap o API | Alta | Alto | Paginación y búsqueda del lado simulado; pruebas con volumen y ventanas de render acotadas. Medir en el equipo objetivo antes de declarar cumplimiento. |
| Confundir cierre contable con un vacío real | Media | Alto | Mostrar estado de cierre, fecha de corte y disponibilidad por separado de la cantidad de filas; verificar una consulta sin registros durante el cierre. |
| Rama sin teclado o mensajes inaccesibles | Media | Alto | Nombres y errores asociados, foco visible, tabla semántica, estados anunciados; axe y navegación manual, con validación de lector de pantalla pendiente si no está disponible. |
| Usar el mock como prueba de controles productivos | Media | Alto | Aislar en loopback, datos sintéticos, sin secretos y sin IdP real. Revisar autenticación corporativa, auditabilidad, límites, custodia de datos y políticas de sesión antes de usar fuera del demo. |
