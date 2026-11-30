# Cómo agregar el detalle de un movimiento

Esta guía describe **un cambio futuro**. La pantalla no forma parte de la entrega; el contrato actual tampoco ofrece un GET por id.

## 1. Define qué significa abrir un detalle

Acordar con producto y API: cuenta, id estable del movimiento, campos que se permiten mostrar, navegación atrás, deep link y tratamiento de 404/403. Agrega el caso de una recarga directa: un detalle no puede depender de que la tabla estuviera cargada primero.

Para un deep link, acuerda un endpoint de detalle autorizado con el proveedor (opción recomendada como evolución, no lo añadas para la prueba). Si solo necesitas una expansión temporal de la tabla, puedes reutilizar la fila ya cargada, pero no anuncies que funcionará tras recarga.

## 2. Implementa en la funcionalidad de movimientos

1. En `frontend/src/app/app.routes.ts`, localiza la carga perezosa de `movimientos`. El código está en `frontend/src/app/movimientos`, organizado en `presentation`, `application` y `data-access`. Agrega una ruta hija perezosa como `/movimientos/:idCuenta/:idMovimiento` solo si se aprueba el cambio.
2. Define el modelo y los resultados en aplicación; añade allí el contrato para obtener el detalle. La vista recibe/solicita estado, no conoce `HttpClient`.
3. Implementa el contrato en acceso a datos con el mapeo DTO → modelo. Usa la sesión existente para acceso, renovación compartida y una sola repetición por token expirado.
4. Crea el componente de presentación con `.ts`, `.html`, `.scss` externos y `.spec.ts` junto al comportamiento. Maneja carga, éxito, no encontrado, no autorizado y error temporal; agrega un enlace atrás y un encabezado accesible.
5. Enlaza desde la referencia de la tabla con un enlace real que pueda usarse por teclado. Conserva los filtros al volver cuando el requisito lo pida. No incluyas datos sensibles en URL ni abandones las restricciones de cuenta.

## 3. Verifica antes de entregar

- Prueba primero: navegación por enlace, acceso directo con sesión válida, 404, 403 y cambio rápido de id sin respuesta atrasada.
- Verifica con teclado: foco, enlace de retorno y lectura de errores. Revisa que la tabla no haga nuevas consultas tras salir de su ruta.
- Ejecuta el comando integral del README y actualiza el registro de decisiones con contrato, motivo y límites. No añadas una dependencia si la existente cubre el caso.
