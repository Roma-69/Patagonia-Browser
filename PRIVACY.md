# Política de privacidad de Patagonia Browser para Android

Última actualización: 1 de diciembre de 2026 (versión 1.4.2). La edición de Windows tiene su [propia política](PRIVACY_WINDOWS.md); las dos funcionan igual.

Patagonia Browser es un navegador gratuito de Patagonia Labs (Christian Ariel Williams). No tiene cuentas de usuario, publicidad propia, analítica ni telemetría, y no hay ningún servidor de Patagonia que reciba tus datos.

## Lo que se guarda en el teléfono

Favoritos, historial, pestañas abiertas, configuración, la IA que elegiste en "Tu IA" y los sitios donde apagaste la protección se guardan solo en el teléfono. Patagonia no los manda a ningún lado.

El PIN del modo chicos no se guarda: se guarda solo una "huella" (PBKDF2) que sirve para comprobarlo.

El motor (GeckoView, de Mozilla) guarda cookies, caché y lo que guardan las páginas, como cualquier navegador. El modo incógnito usa una sesión aparte que se borra al cerrar la última pestaña de incógnito; los archivos que bajes quedan en la carpeta Descargas.

Todo se puede borrar desde la app (historial) o desde Ajustes de Android → Aplicaciones → Patagonia Browser → Almacenamiento → Borrar datos. Desinstalar la app también lo borra.

## Conexiones que hace Patagonia

- **Los sitios que visitás y el buscador.** Reciben lo que recibe cualquier sitio (tu IP, la dirección pedida, cookies). Brave Search es el buscador predeterminado y DuckDuckGo el de respaldo; cada uno tiene su política: [Brave Search](https://search.brave.com/help/privacy-policy), [DuckDuckGo](https://duckduckgo.com/privacy).
- **Bloqueo de anuncios y rastreadores.** Lo hace uBlock Origin, que actualiza sus listas de filtros desde sus servidores públicos. Esos pedidos no llevan tu historial.
- **Escudo contra estafas.** Una vez por día baja listas públicas de páginas peligrosas (malware-filter, en GitLab, GitHub y Cloudflare Pages). La revisión de cada página se hace en el teléfono: **nunca se manda qué páginas visitás**.
- **Modo chicos.** Mientras está prendido, las direcciones de los sitios se resuelven con el DNS familiar de Cloudflare (1.1.1.3), que bloquea sitios para adultos. Cloudflare recibe los nombres de los sitios que se abren (no las páginas ni lo que escribís). Ver la [política de Cloudflare 1.1.1.1](https://developers.cloudflare.com/1.1.1.1/privacy/public-dns-resolver/). Con el modo chicos apagado no se usa.
- **Traductor.** Traduce en el teléfono con el motor de Firefox Translations. La primera vez que traducís un idioma, baja ese idioma desde los servidores de Mozilla; el texto de las páginas no sale del teléfono.
- **Aviso de versión nueva.** Una vez por día consulta la lista pública de versiones en GitHub (también con Patagonia cerrada, para mostrarte una notificación) y, si tocás "Actualizar" o la notificación, baja el APK desde GitHub. Esa consulta no lleva ningún dato tuyo. Se puede apagar en Configuración.
- **Íconos de tus accesos del inicio.** Cuando agregás un acceso, Patagonia le pide al sitio su ícono una sola vez, sin cookies ni sesión, y lo guarda en el teléfono. El sitio recibe tu IP, como en cualquier visita.
- **Tu IA.** Solo abre la IA que elegiste (ChatGPT, Claude, Gemini, etc.) en una pestaña nueva, como un favorito. Patagonia no le manda nada de la página que estás viendo. Patagonia no tiene IA propia.

## Lo que Patagonia hace en el teléfono, sin internet

- **Fotos limpias:** a las fotos que subís se les borran la ubicación GPS, el modelo del celular y la marca FBMD de Facebook/Instagram, antes de salir del teléfono.
- **Aviso de descargas peligrosas** y **sonido de viento** al buscar.

## Permisos

Cámara, micrófono y ubicación: solo si una página los pide, y Patagonia te pregunta antes; Android también te pregunta. "Instalar apps desconocidas" se usa solo para instalar la actualización de Patagonia que vos aceptaste; Android verifica que esté firmada con la misma clave.

## Chicos

Patagonia no junta datos de nadie, tampoco de chicos. El modo chicos es una herramienta para la familia y no manda información a Patagonia Labs.

## Cambios y consultas

Los cambios a esta política se publican en este repositorio, con fecha. Consultas en [GitHub Issues](https://github.com/Roma-69/Patagonia-Browser/issues) (es público: no publiques contraseñas ni datos personales).

Esta política describe lo que hace el código publicado; no es una auditoría independiente ni una garantía de anonimato.
