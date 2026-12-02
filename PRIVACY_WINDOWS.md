# Privacidad de Patagonia Browser para Windows

Última actualización: 1 de diciembre de 2026 (versión 1.4.2). La edición de Android tiene su [propia política](PRIVACY.md); las dos funcionan igual.

Patagonia Browser es un navegador gratuito de Patagonia Labs (Christian Ariel Williams). No tiene cuentas de usuario, publicidad propia, analítica ni telemetría, y no hay ningún servidor de Patagonia que reciba tus datos.

## Datos en el equipo

Patagonia guarda configuración, pestañas de la sesión, historial, favoritos, la IA elegida en "Tu IA", las listas del escudo y excepciones del bloqueo de anuncios en el perfil local de Windows. El PIN del modo chicos no se guarda: se guarda solo una "huella" (scrypt) que sirve para comprobarlo. En el código actual, la carpeta del perfil es `%APPDATA%\patagonia-browser-main`.

Electron/Chromium también puede guardar cookies, caché y almacenamiento de los sitios dentro del perfil. Los archivos descargados se guardan en el destino que corresponda a la descarga. Los datos locales no se deben considerar cifrados por Patagonia.

El código de Patagonia no implementa una cuenta de usuario ni un servidor propio que reciba o sincronice el historial y los favoritos.

El modo incógnito usa una sesión aparte que no se escribe al disco y se borra al cerrar la última pestaña de incógnito; sus descargas salen de la lista en ese momento (el archivo bajado queda en la carpeta que elegiste).

## Navegación y servicios externos

Al abrir una página o realizar una búsqueda, el navegador se comunica con los sitios y el proveedor de búsqueda correspondiente. Esos servicios pueden recibir la dirección IP, la URL o consulta solicitada, cabeceras, cookies y los datos que la persona envíe. Sus propias políticas de privacidad se aplican.

La restauración de pestañas o de la página de inicio también puede abrir conexiones al iniciar el navegador.

La actualización automática (activada por defecto, se puede desactivar en Configuración) consulta cada 6 horas la lista pública de publicaciones del repositorio en la API de GitHub y, si hay una versión nueva, la descarga desde las publicaciones de GitHub. Esas consultas no incluyen el historial, los favoritos ni el contenido de las páginas; GitHub recibe los datos técnicos de la conexión, incluida la IP.

El motor de bloqueo integrado utiliza la biblioteca de Ghostery para descargar y actualizar las listas de anuncios y rastreadores. Estas consultas pueden ocurrir automáticamente al iniciar la aplicación. Los servidores que entregan las listas reciben los datos técnicos necesarios para la conexión, incluida la IP; el código de actualización de Patagonia no adjunta el historial, los favoritos ni el contenido de las páginas a esas consultas.

La excepción de protección para un sitio cambia el bloqueo de ese sitio; no debe interpretarse como un control que impida las descargas de listas. Las actualizaciones de listas no equivalen a actualizar el programa completo.

Brave Search es el buscador y la página de inicio predeterminados: usa su propio índice de la web, sin depender de Google ni de Microsoft. En Configuración se puede elegir DuckDuckGo como respaldo. Lo que se escribe en la barra de direcciones o en el buscador de la nueva pestaña y no es una dirección web se envía al buscador elegido para realizar la búsqueda; se pueden consultar sus políticas de privacidad: [Brave Search](https://search.brave.com/help/privacy-policy) y [DuckDuckGo](https://duckduckgo.com/privacy). Cada sitio visitado aplica sus propias condiciones.

La biblioteca de bloqueo define listas alojadas en GitHub. Las descargas desde ese servicio y el uso del repositorio o de sus páginas de publicaciones se rigen por la [declaración de privacidad de GitHub](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement). La definición de los proveedores de listas se encuentra en el [código de Ghostery Adblocker](https://github.com/ghostery/adblocker/blob/master/packages/adblocker/src/fetch.ts).

La integración del motor se puede consultar en [src/main/adblocker.js](src/main/adblocker.js), y las versiones de las bibliotecas en [package-lock.json](package-lock.json).

**Escudo contra estafas.** Una vez por día baja listas públicas de páginas peligrosas (malware-filter, en GitLab, GitHub y Cloudflare Pages). La revisión de cada página se hace en la computadora: nunca se manda qué páginas visitás ([src/shared/escudo.js](src/shared/escudo.js)).

**Íconos de tus accesos del inicio.** Cuando agregás un acceso en la pestaña nueva, Patagonia le pide al sitio su ícono una sola vez, desde una sesión aparte sin cookies, y lo guarda en la computadora ([src/main/iconosAccesos.js](src/main/iconosAccesos.js)). El sitio recibe tu IP, como en cualquier visita.

**Modo chicos.** Mientras está prendido, las direcciones de los sitios se resuelven con el DNS familiar de Cloudflare (1.1.1.3), que bloquea sitios para adultos. Cloudflare recibe los nombres de los sitios que se abren (no las páginas ni lo que escribís); ver la [política de Cloudflare 1.1.1.1](https://developers.cloudflare.com/1.1.1.1/privacy/public-dns-resolver/). Con el modo chicos apagado no se usa.

**Tu IA.** Solo abre la IA que elegiste en una pestaña nueva, como un favorito. Patagonia no le manda nada de la página que estás viendo. Patagonia no tiene IA propia.

**Login de Google.** En las páginas de inicio de sesión de Google, Patagonia se presenta como lo que es (Chromium/Electron). Si Google no deja entrar, Patagonia puede ofrecer abrir esa página en otro navegador instalado; no lee ni guarda tu contraseña.

## Permisos y contenido de páginas

Los permisos admitidos para los sitios, como cámara, micrófono y ubicación, requieren la confirmación prevista por la aplicación y por el sistema. El permiso concedido a un sitio no impide que ese sitio trate la información según su propia política.

El modo lectura y la limpieza de fotos se hacen en la computadora, sin internet: a las fotos que subís o bajás se les borran la ubicación GPS, el modelo de la cámara y la marca FBMD de Facebook/Instagram.

## Conservación y borrado

El historial puede borrarse desde el navegador. Borrar el historial no implica borrar cookies, favoritos, archivos descargados o todos los demás datos del perfil.

Desinstalar el programa puede conservar el perfil del usuario. Para eliminarlo completamente, primero se debe cerrar Patagonia y guardar cualquier información que se quiera conservar; después se puede eliminar su carpeta de perfil. Esta acción borra las preferencias y datos locales de Patagonia. Los archivos descargados que estén fuera de esa carpeta se administran por separado.

## Consultas

Los reportes pueden enviarse por [GitHub Issues](https://github.com/Roma-69/Patagonia-Browser/issues). Ese espacio es público; no se deben publicar contraseñas, cookies ni historiales personales.

Esta documentación describe el comportamiento del código disponible, no una auditoría independiente ni una garantía de anonimato.

## Traductor de páginas

La traducción se hace dentro de tu equipo, con el motor de Firefox Translations: el texto de la página no sale de la computadora. El inglés viene con Patagonia; la primera vez que traducís otro idioma, se baja ese idioma desde los servidores de Mozilla. Las opciones "Siempre traducir" y "Nunca en este sitio" se guardan solo en tu equipo.

Si elegís **Usar Google (no privado)**, Patagonia abre la página a través de Google Translate: Google recibe la dirección de la página y su contenido. Esa opción se usa solo cuando la tocás.
