# Corazón Moraviano

Sitio oficial de AD Voleibol Corazón Moraviano: React, TypeScript, Vite, Tailwind CSS, React Router, Supabase y Netlify. Incluye páginas públicas, editor protegido, migración SQL y estados vacíos para información aún no publicada.

## Estado de entrega

La web funciona localmente sin credenciales, con el logo oficial y las categorías observadas en [Instagram oficial](https://www.instagram.com/advcorazonmoraviano/). Partidos, resultados, horarios, eventos, noticias y patrocinadores se muestran solo cuando se publican desde Supabase. No hay datos inventados. El formulario que se recibió corresponde a **visorias de octubre de 2025 y está cerrado**: la web muestra WhatsApp como vía de consulta hasta que el club publique un enlace vigente en `/admin/registration_forms`.

La base Supabase del club está en el plan gratuito (`btjiwyovalewolslmkan`), con cinco migraciones, RLS, categorías, contacto inicial, bucket de imágenes y limpieza diaria de partidos aplicados. Hay una cuenta administradora habilitada. El sitio se publica desde la rama `main` del repositorio privado [`pabloevv/corazon-moraviano-web`](https://github.com/pabloevv/corazon-moraviano-web) en [corazon-moraviano.netlify.app](https://corazon-moraviano.netlify.app/), dentro del plan Free de Netlify. La web local está conectada mediante `.env.local` (archivo ignorado por Git). Aún no se han cargado perfiles reales del cuerpo técnico ni formularios vigentes. No se incluyen claves privadas.

## Ejecutar en local

Requiere Node 22.19 o posterior.

```bash
npm ci
cp .env.example .env
npm run dev
```

En Windows PowerShell, usá `Copy-Item .env.example .env`. Abrí `http://127.0.0.1:5173`.

El sitio público muestra contenido inicial verificado mientras no se configure Supabase. El panel `/admin` informa que falta configuración. Para probar el build: `npm run build`; para servirlo: `npm run preview`; para pruebas: `npm test`.

## Configurar Supabase

1. Creá un proyecto Supabase y ejecutá, en orden, [`supabase/migrations/202609250001_initial.sql`](supabase/migrations/202609250001_initial.sql), [`supabase/migrations/202609270001_staff_and_match_retention.sql`](supabase/migrations/202609270001_staff_and_match_retention.sql), [`supabase/migrations/202609280001_registration_forms.sql`](supabase/migrations/202609280001_registration_forms.sql) y [`supabase/migrations/202609280002_admin_approval.sql`](supabase/migrations/202609280002_admin_approval.sql) y [`supabase/migrations/202609280003_protect_owner.sql`](supabase/migrations/202609280003_protect_owner.sql) en SQL Editor. En un proyecto existente, aplicá solo las migraciones faltantes. La segunda añade perfiles del cuerpo técnico y una tarea diaria con `pg_cron` que elimina partidos y marcadores 120 días después de la fecha del partido. La tercera añade formularios con fechas de vigencia y RLS. La cuarta añade solicitudes y aprobación por otro administrador; la quinta protege la cuenta principal. Luego ejecutá [`supabase/verify.sql`](supabase/verify.sql): debe mostrar 13 tablas con RLS, 8 categorías, una configuración, el bucket con sus cuatro políticas de administrador y la tarea de limpieza activa.
2. En Authentication → Sign In / Providers → Email, habilitá registro por correo y conservá la confirmación de correo. Cada persona crea cuenta desde `/admin`, confirma el enlace recibido, ingresa y espera aprobación de otro administrador. El registro por sí solo no concede permisos.
3. Con el usuario ya creado, agregalo como administrador desde SQL Editor (reemplazá el correo):

```sql
insert into public.admin_users(user_id)
select id from auth.users where email = 'admin@dominio.example'
on conflict do nothing;
```

4. En Project Settings → API, copiá **Project URL** y **publishable key** a `.env`:

```text
VITE_SUPABASE_URL=https://PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
VITE_SITE_URL=https://tu-dominio.example
```

La clave anon antigua puede usarse en `VITE_SUPABASE_ANON_KEY` si el proyecto aún no ofrece publishable key. **Nunca coloqués secret key o service-role key en variables `VITE_` ni en el repositorio.**

5. En Authentication → URL Configuration, indicá el dominio final como Site URL. Agregá URLs de desarrollo/previews permitidas solo si las usás. Entrá a `/admin`; la membresía `admin_users` y RLS protegen las ediciones.

La migración crea categorías observadas (U13/U15/U17/U19 y Liga de Ascenso), contacto oficial y configuración inicial. Los horarios, sedes, nombres de entrenadores, partidos y demás datos pendientes se cargan desde el panel. Las fechas del panel se editan como hora de Costa Rica; en PostgreSQL quedan como `timestamptz`.

### Medios

El editor acepta JPG, PNG, WebP y AVIF hasta 5 MB. Guarda archivos en Supabase Storage, bucket público `club-media`, bajo prefijos `club/`, `categories/`, `staff/`, `news/`, `events/`, `opponents/`, `sponsors/` y `social/`. Las fotografías del cuerpo técnico se almacenan como archivos y la base solo conserva su URL; preferí WebP o AVIF comprimidos para ahorrar espacio. Los objetos subidos a ese bucket tienen URL pública incluso si el contenido asociado todavía está en borrador. No subás imágenes privadas allí.

Los tres logos suministrados permanecen sin rediseño: [`public/images/logo.png`](public/images/logo.png) es el oficial a color; [`public/images/logo-black.png`](public/images/logo-black.png) se usa en fondos claros y [`public/images/logo-white.png`](public/images/logo-white.png) en fondos oscuros o azules donde ofrece mayor contraste. La fotografía hero puede configurarse desde el panel cuando el club proporcione una imagen autorizada.

## Publicar en Netlify

El proyecto Netlify `corazon-moraviano` ya importa la rama `main` de GitHub. [`netlify.toml`](netlify.toml) fija Node 22.19, `npm run build`, directorio `dist`, redirección SPA y cabeceras de seguridad. Netlify tiene configuradas `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` y `VITE_SITE_URL` para los builds. Supabase Auth usa `https://corazon-moraviano.netlify.app` como Site URL y admite el inicio y `/admin` como redirecciones. Las cuentas nuevas requieren confirmación de correo y aprobación en `/admin/access`.

Cada push a `main` inicia un nuevo deploy. Antes de anunciar perfiles del cuerpo técnico, cargá la información real en `/admin/staff_members` y activá «Visible» en cada ficha.

No hay llamadas de servidor ni secretos necesarios para el sitio actual. El frontend consulta contenido publicado directamente a Supabase con RLS. El archivo [`netlify.toml`](netlify.toml) establece cabeceras de seguridad y cache para recursos con hash.

## Gestión cotidiana

`/admin` ofrece CRUD de categorías, cuerpo técnico, formularios de inscripción, entrenamientos, sedes, partidos, eventos, noticias, publicaciones sociales, patrocinadores y configuración. En «Cuerpo técnico» podés cargar nombre, cargo, experiencia, títulos o certificaciones, presentación y fotografía; el perfil aparece en `/cuerpo-tecnico` al activar «Visible». En «Inscripciones», cargá título, enlace HTTPS, categoría opcional, indicaciones y fechas opcionales; activá «Visible en el sitio» para publicarlo. La página muestra los formularios vigentes y oculta los cerrados. En «Administradores», aprobá solicitudes de cuentas confirmadas o quitá acceso; una cuenta no puede aprobarse ni quitarse a sí misma. Para resultados, usá «Finalizado» y anotá los sets de ambos equipos. El panel valida campos, formatos y marcadores; la base añade restricciones.

Los partidos futuros siguen disponibles hasta su fecha; los partidos pasados y sus resultados dejan de ser públicos al cumplir 120 días. La tarea diaria elimina también los borradores vencidos para recuperar espacio de base de datos. Las imágenes de rivales cargadas en Storage no se eliminan automáticamente, porque una misma imagen puede usarse en varios partidos; revisá los archivos huérfanos periódicamente.

El panel permite eliminar registros tras una confirmación. Los medios cargados en Storage **no** se borran automáticamente al eliminar un registro: limpiá imágenes huérfanas de forma controlada desde Supabase Storage.

Las publicaciones en redes se agregan manualmente en `social_posts` con enlace original y una imagen propia o autorizada subida a Storage. La interfaz utiliza la misma tabla si más adelante se automatiza la sincronización.

## Instagram automático, opcional

Para habilitarlo más adelante: crear acceso oficial a Instagram Graph API en Meta, guardar credenciales solo como secretos de Netlify Functions, añadir una función programada que consulte medios permitidos, normalice datos y haga `upsert` por `(platform, external_id)` en `social_posts`. Guardar imágenes estables y autorizadas en Storage; no usar URLs temporales del CDN de Instagram. Respetar `is_visible` para no volver a mostrar elementos ocultos manualmente. Frontend ya lee `social_posts` sin cambiarse. Ningún token de Meta se incluye hoy y **no se hace scraping ni automatización de navegador en producción**.

## Datos y derechos

El diseño se basó en los materiales suministrados y la investigación de la cuenta oficial. El club debe confirmar cualquier fotografía para uso público; la web inicia con el logo oficial porque las descargas de fotografías desde Instagram no fueron viables en el entorno de desarrollo. No se copiaron imágenes de otros clubes.

Notas de investigación: [`docs/brand-research.md`](docs/brand-research.md).
