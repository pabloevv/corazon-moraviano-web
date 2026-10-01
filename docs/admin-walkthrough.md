# Recorridos del panel

El primer ingreso de una cuenta aprobada ofrece una guía con burbujas junto a
los controles reales. Siguiente cambia de sección y de página. Un puntero
visual animado indica dónde mirar; no mueve el cursor del usuario ni bloquea
el panel. Ayuda, en la barra superior, permite repetir el recorrido.

Al cerrar o terminar, se guarda `admin_walkthrough_v1` en los datos de la
cuenta de Supabase. El almacenamiento local por usuario sirve de respaldo si
la actualización de la cuenta no está disponible. No requiere tablas nuevas.

## Datos junto a las páginas reales

- `src/pages/Admin.tsx`: información de las secciones que usan el editor común.
  Los nombres de los campos se toman de su configuración actual.
- `src/admin/Schedule.tsx`: guía de Fechas y primer paso de importación.
- `src/admin/Access.tsx`: guía de Administradores.
- `src/admin/ScheduleImport.tsx`: pasos del recorrido real de importación,
  requisitos de imagen y zonas de ampliación de la referencia semanal.

Una sección sin guía o con `active: false` no entra al recorrido. Las secciones
desactivadas en la configuración también quedan fuera. Una sección sin
registros conserva su guía para explicar cómo agregar el primero.

`WalkthroughBubble.tsx` es el componente reutilizado por ambos recorridos.
Resalta elementos existentes, sigue desplazamientos y ajusta su posición a
pantallas pequeñas. Desplaza los paneles internos y luego la ventana hasta
mostrar cada control, respetando la altura real de sus cabeceras. Repite el
ajuste cuando se abren imágenes o cambia la distribución; los desplazamientos
manuales siguen libres. Las fechas de la lista permanecen con sus actividades
y se desplazan con ellas. En ventanas del flujo real se coloca dentro de esa misma
ventana, sin abrir un modal explicativo. Escape o Cerrar guía detienen el
recorrido sin guardar ni cerrar formularios.

## Importar un horario

Desde el paso Fechas, la guía lleva a la página real y señala Importar horario.
Dentro de esa ventana, señala selección de imagen, análisis, actividades,
categoría, sede, horas y guardado. Espera a que las acciones reales terminen.
También acompaña el formulario real de sede externa.

La referencia permite acercar semana, columnas, categorías y horas. Es la
imagen semanal ya incluida en el proyecto. No hay una simulación de guardado
en el producto; el usuario trabaja con su archivo y sus actividades reales.

Verificación: pruebas de inclusión dinámica, primer ingreso, requisitos para
avanzar y posición de burbujas; comprobación de tipos y compilación del sitio.
Se verificaron las burbujas en escritorio y móvil, la navegación entre
secciones y la selección de imagen con una sesión administrativa real, sin
importar actividades nuevas.
