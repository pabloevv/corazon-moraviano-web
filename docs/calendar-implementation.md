# Fechas, formularios e importación OCR

## Entrega y activación

Implementación integrada con Supabase; migración probada en PostgreSQL local. No se modificó ni desplegó producción durante este trabajo. Aplicar `supabase/migrations/202609280004_sports_calendar.sql` después de las cinco migraciones existentes, comprobar `supabase/verify.sql` y desplegar el frontend conjuntamente. La aplicación nueva requiere esa migración: las consultas incluyen columnas nuevas.

Se conservan registros, relaciones y horarios recurrentes. Se retira la antigua tarea que borraba partidos después de 120 días. La visibilidad histórica de Partidos conserva su ventana pública anterior; conservar en DB no equivale a publicar todo el historial.

Variables existentes: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (o `VITE_SUPABASE_ANON_KEY` antiguo) y `VITE_SITE_URL`. No se requieren nuevas claves, Edge Functions, Netlify Functions, cron de extracción ni credenciales de proveedores de IA. Auth y aprobación de administradores siguen vigentes.

## Archivos y componentes

| Archivos | Responsabilidad |
| --- | --- |
| `src/admin/components.tsx`, `Editor.tsx`, `ImageUploader.tsx`, `config.ts`, `form.ts`, `admin.css` | Modal nativo, foco, confirmación, campos por grupos, selector visual de fechas, horas de Costa Rica, imágenes con recorte y compresión, marcadores por sets, sede externa atómica. |
| `src/admin/Schedule.tsx`, `ScheduleImport.tsx`, `schedule.css`, `pages/Admin.tsx` | Calendario mensual/semanal/lista, filtros, CRUD, importación editable, categorías equivalentes, duplicados, fuente privada. |
| `src/lib/ocr/table.ts` | Plantilla semanal configurable, umbrales relativos, detección de columnas, filas y celdas combinadas, normalización de color y contraste. |
| `src/lib/ocr/browser.ts`, `recognize.ts`, `parser.ts` | Resolución, corrección proyectiva mediante esquinas, OCR español en Web Worker, coordenadas de cada celda, reglas deterministas, generación de actividades. |
| `src/lib/scheduleImport.ts`, `calendar.ts`, `publicSchedule.ts`, `social.ts` | Validación runtime, fechas locales, combinación de calendario, URLs sociales y portada de respaldo. |
| `src/lib/content.tsx`, `pages/Public.tsx`, `App.tsx`, `styles.css` | `/fechas`, proyecciones públicas explícitas, sedes externas y feed editorial adaptable. |
| `scripts/prepare-ocr.mjs`, `package.json`, `netlify.toml` | Recursos OCR propios, carga diferida, caché, CSP para WASM y workers del mismo origen. |
| `supabase/migrations/202609280004_sports_calendar.sql`, `supabase/tests/sports_calendar.sql`, `supabase/verify.sql` | Esquema, RLS, validaciones, importación transaccional y verificaciones. |

## Flujo OCR real

1. **Fechas → Importar horario**: arrastrar o seleccionar PNG/JPG/WebP de hasta 2 MiB. El original no se altera. PDF debe exportarse como imagen.
2. El navegador evalúa resolución (mínimo 800 × 400; máximo 20 MP), normaliza y detecta ocho columnas. La plantilla utiliza bordes relativos y la columna de categoría para identificar cada actividad; las celdas combinadas se propagan según sus límites.
3. Para fotografías inclinadas, el administrador puede indicar cuatro esquinas porcentuales de la página completa. La transformación proyectiva endereza la imagen de trabajo. No hay detección automática universal de perspectiva. Una tabla no reconocible se rechaza con explicación; no se importa texto desordenado.
4. Tesseract.js 6.0.1 reconoce cada celda, guardando texto, confianza, coordenadas y filas abarcadas. Semana y leyenda se leen por separado. Texto de categoría es prioritario; color no determina categorías. No hay imágenes/base64 dentro del JSON de DB.
5. Reglas españolas interpretan semana, fecha por fila y horarios AM/PM. Convocatoria permanece separada del inicio. Una competición sin rival/inicio queda `NEEDS_REVIEW`; no se inventa un partido. `23/08` en observaciones de reprogramación no sustituye la fecha del domingo.
6. La imagen original se sube a `schedule-sources` privado. `register_schedule_extraction` registra metadatos y extracción; lectura y escritura exigen administrador aprobado. Los datos OCR se consideran entrada no confiable.
7. Revisión muestra original, todas las filas y campos editables. Verde: completo; amarillo: pendiente/baja confianza; rojo: contradicción. Categorías se vinculan a registros existentes o alias explícitos; nunca se crean automáticamente. Las sedes detectadas se asignan o registran como externas.
8. `preview_schedule_import` compara fecha, categoría, tipo, hora, sede y rival. Se puede conservar, actualizar u omitir. `commit_schedule_import` vuelve a comprobar bajo bloqueo y guarda toda la selección o ninguna. Confirmación humana obligatoria; nuevos registros y actualizaciones quedan **en borrador**. Publicación posterior explícita.

Partidos se guardan únicamente en `matches`; entrenamientos con fecha en `sports_activities`. La vista `sports_calendar` los unifica con eventos. Horarios recurrentes anteriores siguen en `training_schedules`; las coincidencias exactas con una sesión fechada se muestran una vez. Convocatorias, entrenadores, uniformes, notas y referencias de fuente permanecen en `activity_private_details`, fuera de las consultas públicas.

La primera plantilla soportada es la tabla semanal Moravia de ocho columnas. Las imágenes independientes de calendario de partidos de cinco columnas no tienen todavía extractor dedicado: sus partidos pueden crearse manualmente. OCR puede confundir acentos, símbolos `#` y números; siempre se conserva el texto original por celda y se exige revisión. No se afirma reconocimiento perfecto de todos los formatos.

## Presupuesto: Supabase 500 MB y Netlify Free

- OCR utiliza CPU del dispositivo, no cómputo de servidor. Los recursos estáticos se preparan en `predev`/`prebuild`; no se carga OCR al visitar páginas públicas. WASM y español se sirven desde `/ocr/v1/`, con caché prolongada y caché local del idioma. Cambiar la versión de esa ruta al actualizar recursos.
- DB conserva texto, relaciones, metadatos y rutas. Cada extracción/revisión tiene límite de 256 KiB; máximo 100 actividades por lote y 200 importaciones. Guardado de nuevas extracciones se detiene al alcanzar 450 MB de DB, dejando margen al límite de 500 MB.
- Originales privados: máximo 200 archivos × 2 MiB, separados del presupuesto de PostgreSQL. Esto es un límite conservador de la aplicación, no una promesa sobre cuotas disponibles del proveedor. Revisar Storage y consumo global antes de ampliarlo.
- Fotografías y escudos: compresión WebP, límite de salida 1 MiB, dimensiones por uso, recorte visual. Se evita borrar archivos que ya estaban referenciados.
- Calendario consulta períodos acotados; listados administrativos paginan. No hay polling continuo, scraping ni tareas programadas de sincronización.
- Recursos OCR iniciales consumen transferencia del hosting; caché reduce repeticiones. No se garantiza costo cero si se exceden las cuotas generales del sitio.

## Instagram

Se implementó alternativa editorial: URL pública válida, portada propia/autorizada, texto, formato foto/reel/carrusel, orden y visibilidad. Links apuntan al original; portada de respaldo mantiene el diseño si falla una imagen. No se reproducen videos ni se descubre contenido automáticamente. El sitio no depende de disponibilidad de scripts de Instagram.

Investigación consultada el 29/09/2026: [Juicer API](https://www.juicer.io/api/pricing) ofrece créditos de prueba y planes pagados; [Elfsight](https://elfsight.com/instagram-feed-instashow/pricing/) limita vistas en su plan gratuito. No se encontró una opción verificada que justificara añadir esa dependencia al presupuesto actual. La elección editorial evita credenciales y consultas periódicas. Documentación de [Tesseract sobre instalación local](https://github.com/naptha/tesseract.js/blob/master/docs/local-installation.md) respalda servir worker, núcleo e idioma propios.

## Verificación reproducible

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run test:ocr
```

`src/lib/ocr/actual-image.test.ts` ejecuta Tesseract sobre la **imagen suministrada**, conservada como fixture: 15 filas, semana 28/09–04/10/2026, celdas combinadas, martes 17:15/17:20–18:50, viernes 18:00–20:00 y 19:00–20:50, competición del sábado con convocatoria 08:00 e inicio/rival nulos. También verifica geometría a distinta resolución. Las pruebas de esquema transcritas son adicionales y no sustituyen la ejecución OCR.

`supabase/tests/sports_calendar.sql` debe ejecutarse con las migraciones en una DB **local desechable**, nunca producción. Verifica Costa Rica, CRUD, sede externa, sets, rollback, duplicados, RLS, campos privados y URLs de Instagram; revierte fixtures al finalizar. No hay script lint configurado en este repositorio.

Validación de navegador realizada en entorno local sin credenciales: formularios a 390 px, selector de fecha, recorte sin deformación, confirmación de cambios sin guardar y OCR Web Worker con la imagen real. El guardado de Storage/Auth no se probó contra producción; depende de aplicar la migración y del proyecto configurado.
