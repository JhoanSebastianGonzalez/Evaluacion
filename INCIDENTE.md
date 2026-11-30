# Incidente: la sesión se revoca durante una inscripción

**Causa raíz:** cuatro respuestas `401 TOKEN_EXPIRADO` dispararon cuatro renovaciones independientes. Todas llevaron la misma cookie rotativa. La primera la consumió; la segunda fue interpretada como reutilización y revocó toda la familia. La aplicación actual redirigió al ingreso y descartó el formulario. No fue un cierre por simple inactividad.

## Secuencia y evidencia

Las líneas cuentan desde la primera entrada del registro suministrado, sin incluir el delimitador de código.

| Líneas | Evidencia | Interpretación |
|---|---|---|
| 1, 39 | Renovación exitosa a las 10:02:11; token de acceso de 300 s, inactividad de 900 s | Vencimiento esperado alrededor de las 10:07:11; expirar acceso no obliga a cerrar sesión. |
| 3, 7–8, 15 | Seis solicitudes, dos 429 y un render de 3.000 filas de 2.140 ms | Incidente de carga y rendimiento, independiente de la revocación. |
| 20–24 | Cambio al formulario y tres ciclos de refresco de movimientos todavía activos | El trabajo de una pantalla abandonada produjo el disparador durante el formulario. |
| 25–32 | Cuatro 401 por expiración y cuatro renovaciones en 4 ms | Cada GET intentó resolver por su cuenta una renovación que debía compartirse. |
| 33–38 | Una rotación exitosa, reutilización, revocación, redirección y descarte | El proveedor respondió según su política; el cliente originó la carrera. |
| 40 | Otra empresa renueva después con una sola solicitud 401 | Contraejemplo al supuesto de fallo general del proveedor. |

## Hipótesis descartadas

- **Desfase de reloj (líneas 1, 4, 25–28, 39):** 2,8 s podrían afectar un cálculo de proximidad, pero la expiración coincide con la vigencia registrada y no explican la reutilización confirmada por el proveedor.
- **Analítica o CSP (5, 33–37):** la política estaba en modo solo reporte; nada en el registro vincula la advertencia con cuatro renovaciones. No demuestra que un script externo sea inocuo.
- **429 o latencia del core (7–8, 12–14, 17–19):** las consultas se recuperaron minutos antes; no son la causa de la revocación (34).
- **Inactividad de 900 s (1, 39):** entre la renovación y el fallo pasan aproximadamente 300 s, no 900 s.
- **Caída general del proveedor (33, 40):** respondió con éxito a la primera renovación y a otra empresa posteriormente.

## Prevención y diagnóstico

- Compartir una sola renovación en curso. Las solicitudes esperan esa renovación y solo repiten una vez con el token nuevo; una escritura usa la misma clave de idempotencia.
- Dejar de consultar al abandonar movimientos y cancelar búsquedas obsoletas. No precargar seis páginas ni renderizar el total de filas.
- Ante un fallo terminal limpiar credenciales en memoria y el borrador de esa sesión; ofrecer regresar al ingreso. No volver a enviar la cookie rotada en un bucle.
- Medir cantidad de intentos/renovaciones, códigos 401/429 y latencia, correlacionando eventos con un identificador técnico no sensible. Nunca registrar cookies, tokens ni campos del formulario.
- Para verificar la hipótesis en un entorno controlado, hacer llegar respuestas de acceso expirado a la vez con un doble de API; comprobar una sola renovación, reutilización del resultado y ausencia de solicitudes periódicas desde el formulario.
