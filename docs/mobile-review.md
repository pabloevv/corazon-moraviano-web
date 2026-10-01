# Revisión responsive móvil

Fecha de revisión: 30 de septiembre de 2026.

## Cambios

- Los contenedores flex y grid pueden reducirse y los nombres, direcciones y palabras largas se ajustan al espacio disponible.
- La navegación pública pasa al menú compacto hasta 1120 px. El ticker se ajusta sin cortar texto.
- Las tarjetas de categorías crecen con su contenido. Las publicaciones sociales muestran el texto completo en teléfonos y tabletas.
- Los filtros de partidos, agenda y administración se apilan en pantallas estrechas. Los nombres seleccionados se muestran completos debajo del selector cuando corresponde.
- Los formularios móviles usan una columna, controles de 16 px y acciones apiladas. El editor de imágenes también se apila.
- Los diálogos aprovechan el ancho disponible, conservan desplazamiento vertical y permiten leer títulos, avisos y acciones completos.
- El calendario mensual y semanal presenta días apilados hasta 700 px, con fecha completa, hora final y sede. Las vistas de escritorio conservan su cuadrícula.
- El selector de fecha separa mes y navegación. Los controles de hora se distribuyen en dos columnas.
- La referencia de importación muestra sus pestañas en varias filas. La revisión OCR apila lista y editor, y permite acceder a sedes externas, equivalencias y guías.
- El contacto de WhatsApp se coloca después del pie de página en teléfonos para evitar cubrir contenido.

## Cobertura

Se revisaron las 14 rutas públicas: inicio, nosotros, cuerpo técnico, categorías y detalle, fechas, partidos, eventos y detalle, noticias y detalle, inscripciones, contacto y página no encontrada.

Se revisaron las 12 secciones administrativas: inscripciones, cuerpo técnico, categorías, fechas, sedes, partidos, eventos, noticias, redes sociales, patrocinadores, configuración y administradores. La revisión incluye los diez editores de registros, inicio de sesión, registro, solicitud pendiente, menú lateral, guías, confirmaciones, calendario, edición de imágenes e importación de horarios con diálogos anidados.

## Validación

- Chromium automatizado con anchos de 320, 375, 390, 430, 600, 768, 850, 1024 y 1440 px; también orientación horizontal de 844 × 390 y pantalla corta de 320 × 568.
- Datos de prueba con nombres extensos, palabras sin espacios, direcciones largas, publicaciones completas, imágenes, ocho categorías y quince actividades extraídas.
- Auditoría inicial de 421 estados. Después de las correcciones, 310 comprobaciones adicionales terminaron sin desbordamiento de página, contenido fuera del ancho disponible ni texto recortado inesperado.
- Verificación visual de encabezado móvil, partido destacado, publicación social, formularios, calendario y revisión de importación.
- `npm run build`: correcto, incluida comprobación TypeScript.
- `npm test`: 44 pruebas correctas en 10 archivos.

Las pruebas del panel usan respuestas locales interceptadas: no crean cuentas ni modifican contenido o permisos reales. Las imágenes ampliadas y las diapositivas inactivas del carrusel conservan sus recortes intencionales dentro de sus propios visores. La validación de navegador se realizó con Chromium; no sustituye una prueba física en cada dispositivo.

Los scripts, resultados JSON y capturas de esta sesión están en `.qa/`, que permanece ignorado por Git.
