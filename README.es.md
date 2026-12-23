<img src="app-icon.png" width="96" alt="">

# Links Hoard

Biblioteca local de «leer después»: guarda una URL, obtén el texto extraído del artículo, etiquétalo y subráyalo, busca en todo y deja que un asistente lo use por MCP. [English](README.md)

## Qué es

Links Hoard guarda los enlaces en un único archivo SQLite de tu propio ordenador. Al guardar un enlace se descarga la página en segundo plano y se extrae el artículo legible (título, autor, extracto, texto completo), de modo que lees una copia limpia y puedes buscar en ella después. Además de marcadores, sigue feeds y páginas, descarga medios, digiere vídeos, narra artículos y responde preguntas sobre lo que has guardado.

Funciona como un Hoard propio, con su servidor, puerto, carpeta de datos y puente MCP. El manifiesto lo identifica como la biblioteca externa de lectura y enlaces de Writer's Hoard.

## Qué hace

### Guardar y leer
- Pega una URL, usa el bookmarklet, comparte con la PWA instalada en un navegador compatible con destinos de uso compartido o llama a `save_link`. La app guarda el enlace al instante y pone la descarga en cola. `save_link` espera hasta 10 segundos por la extracción. Se ignoran parámetros de seguimiento, fragmentos, puertos por defecto y barras finales al detectar duplicados.
- Los enlaces a PDF, DOCX y EPUB se leen como texto (los párrafos se reconstruyen a partir de la maquetación del PDF y se eliminan las cabeceras repetidas). En una página de resumen o HTML de arXiv, la app usa el PDF del artículo si puede leerlo y recurre al texto de la página guardada si falla.
- Una extensión para navegadores Chromium (`extension/`) captura la página tal como la muestra el navegador, incluso con una sesión iniciada, o el PDF, DOCX o EPUB abierto. Envía el contenido a Links y abre el enlace guardado en el nivel 2 de Plegar. Con Hoard Hub, su extensión hace lo mismo y además subraya en la propia web: esos subrayados viven aquí, con su color y su sitio, y se vuelven a encontrar en la página.
- El lector pone el artículo en una hoja y, en el margen, las etiquetas, las notas y cada subrayado junto a las palabras que marca. Se elige el tamaño de letra y si la hoja es de papel o de noche. Al seleccionar texto se subraya, se subraya con nota, se guarda como pasaje o se marca por dónde vas; la Bandeja enseña lo que dejaste a medias en **Seguir leyendo**. La **cola de lectura** mantiene el orden que le das y abre cada página en su punto guardado. Se busca dentro del artículo y de sus traducciones guardadas, y se abre o se copia la dirección de cada coincidencia.
- La biblioteca enseña cada página como una hoja tan larga como su texto, o en una lista por días. Filtra por sitio, etiqueta y favorito, y al volver del lector mantiene la búsqueda, los filtros y la página. Una búsqueda se guarda con nombre y queda a la vista en todas las listas. **Elegir varias** etiqueta, marca, archiva o reúne muchas a la vez.
- Búsqueda de texto completo (SQLite FTS5, con alternativa automática `LIKE`) en título, descripción, texto, notas, etiquetas y transcripciones de vídeo.
- Pega una lista en la Bandeja o importa una exportación de marcadores del navegador (HTML Netscape) en Ajustes. Los enlaces repetidos conservan su ficha.
- La barra espaciadora enseña una página, un subrayado o una colección sin abrirlos ni cambiar su estado de lectura. **Ctrl K** busca en todas las apps y ofrece qué hacer con lo que hay delante. Las cosas se arrastran entre apps, a una colección y a la bandeja común.
- **Colecciones** agrupa lecturas por tema. Añade enlaces desde su ficha, ponlos en orden y comparte la dirección de la colección. Puedes guardar un dossier documental con sus extractos y abrirlo desde la colección. **Contexto para un chat** junta las lecturas de una colección en un solo texto: primero tus indicaciones y después lo que subrayaste, citaste o anotaste en cada una y todo el texto que quepa en el tamaño que elijas, o solo lo que hable de un tema. Cópialo en cualquier chat o pregunta a Faustus por la colección. Desde cualquier lista, selecciona varios enlaces y elige **Reunir para un chat**.
- **Propuestas**: un asistente puede ordenar una lectura, una colección o la biblioteca entera sin tocarla. Sus cambios en títulos, notas, etiquetas, estado, subrayados y orden de una colección esperan en su sitio, y conservas o descartas cada uno. Lo que conservas se puede deshacer.
- Una página o una colección que guardó un asistente se quita entera desde **Cambios**, en el Hub. Si la recuperas, vuelve con sus etiquetas, notas y subrayados, y su texto se descarga otra vez.
- Resumen semanal de lo guardado desde una fecha, agrupado por sitio.
- Sugerencias de «para leer hoy» entre lo guardado sin leer, y planes de lectura que encajan textos completos sin leer en un presupuesto de minutos. Véase [docs/READING_PLAN.md](docs/READING_PLAN.md).
- **Subrayados** reúne las citas y notas de todas las lecturas. Puedes buscar, editar la nota, abrir la cita exacta y copiar la página de resultados en Markdown. Al volver del lector se recuperan la búsqueda y la página del cuaderno. También puedes enviar los subrayados como tarjetas.

### Preguntar a un artículo guardado
- El lector responde preguntas sobre un artículo con el modelo del Hub, con citas exactas y anclas de párrafo clicables; se avisa de citas inválidas y de texto cambiado. Las preguntas y respuestas son transitorias. Véase [docs/ARTICLE_QUESTIONS.md](docs/ARTICLE_QUESTIONS.md).

### Enlaces de la familia

Un `hoard://app/tipo/id` en el texto del lector, en un subrayado o en las notas se convierte en un enlace compacto «app · título» que abre el sitio exacto en la app que lo tiene. El servidor reenvía la apertura al Hub con el token de la app (`/api/family/open`, `/api/family/open/describe`); la página carga el script común desde `/api/family/uri-links.js`.

`link_to_application` convierte una oferta guardada en una candidatura de la app de búsqueda de empleo, con el enlace como origen. Repetirlo reutiliza la misma candidatura y el origen abre el enlace guardado.

### De cualquier app y a cualquier app

El manifiesto declara lo que Links recibe (una dirección web: para guardar la página o para descargar su vídeo o solo su sonido) y lo que entrega (una página en Markdown, su dirección o leída en voz alta; un subrayado con su fuente; una colección de lecturas). Con eso el Hub calcula el camino entre Links y cualquier otra app, y enseña una página, los fotogramas de su vídeo o su lectura sin abrirla. Rutas: `GET /api/family/things`, `/api/family/things/preview` y `/api/family/material`.

### Relacionado en la familia
- El lector termina con resultados de otras aplicaciones agrupados por origen. El botón junto al título lleva a la sección y muestra el recuento cuando llegan. El servidor consulta la memoria central con el título guardado, en la esfera personal y excluyendo Links. El panel muestra la espera y permite reintentar si la consulta falla.
- Las direcciones de familia llevan directamente al lector, párrafo, segmento de transcripción o subrayado. La llegada conserva el estado de lectura y marca el título, párrafo o cita cuando procede. Desde el lector puedes copiar la dirección, publicar la lectura y sus subrayados en la memoria central o guardar el texto extraído como documento y abrirlo.
- **Fichas vinculadas** busca en la memoria central o acepta una dirección de familia. Guarda las referencias elegidas junto a la lectura y abre cada ficha en su localizador.
- Cuando otra aplicación envía una URL, el lector conserva las fichas de origen y permite abrirlas en su lugar exacto. Los envíos repetidos conservan el mismo enlace guardado.
- **Pasajes** guarda extractos, párrafos y subrayados en el orden de selección, con la dirección y revisión de su fuente. Envía el conjunto a un cuaderno de estudio o úsalo para respaldar una hipótesis. El lector conserva los recibos y abre los resultados desde la lectura de origen.

### Plegar y traducir
- **Plegar** muestra el texto extraído en cinco niveles con un botón por nivel o las teclas 1–5, + y −. Los niveles son texto completo, frases clave literales, idea clave de cada sección y por qué importa, una línea por sección y mapa de temas. El modelo del Hub genera los niveles 3–5 bajo demanda y la app los guarda por versión del texto e idioma. Los extractos enlazan al pasaje guardado y a la página original. El mapa de temas abre las secciones que abarca. Las notas siguen vinculadas a sus pasajes. El plegado está disponible como JSON a través de la API. Véase [docs/FOLD.md](docs/FOLD.md).
- Lectura bilingüe: el lector muestra cada párrafo con su traducción debajo, en el idioma elegido, traducida por el modelo del Hub y guardada. Conserva el idioma en la sesión y abre la traducción guardada cuando la dirección la identifica.

### Vigías
- Sigue un feed RSS/Atom, un repositorio de GitHub (versiones, etiquetas o commits) o una página normal (diferencia de texto en cada cambio), cada uno con su propio intervalo.
- Las vigías de lista siguen las entradas de una página sin feed (ofertas, productos, anuncios) con un selector CSS encontrado automáticamente o dado por ti.
- Las novedades se abren, se dan por vistas o se guardan como enlaces, solas si así se quiere.
- **La copia guardada** no cambia sola. Cuando una página dice otra cosa que lo guardado, Links lo avisa en Vigía y en el lector y enseña, palabra por palabra, qué se ha ido y qué ha llegado, los subrayados que se perderían y lo que otras apps han hecho con ella: documentos, presentaciones, audios. Puedes ponerla al día, ponerla al día y rehacer lo que salió de ella, o quedarte con la tuya. Lo que alguien ha retocado después no se rehace solo, las copias anteriores se guardan y se puede volver a cualquiera. Véase [docs/SAVED_COPY.md](docs/SAVED_COPY.md).

### Guardar un sitio entero
- Mapea un sitio o sección a partir de sus sitemaps y enlaces, con patrones de inclusión y exclusión, y guarda las páginas como enlaces en una tarea en segundo plano que respeta `robots.txt`, salta las páginas guardadas y se puede reanudar o cancelar. Al quitar una tarea del historial se conservan sus enlaces.

### Descargas
- Vídeo, audio y publicaciones de fotos de YouTube, X, Instagram, TikTok, SoundCloud, Vimeo, Twitch, Reddit, Facebook, Bilibili y cualquier otro sitio que admita yt-dlp, usando yt-dlp, gallery-dl y ffmpeg como programas aparte.
- Formatos `video`, `audio` (MP3 con ffmpeg), `image` o `auto` (vídeo con alternativa de fotos). Puedes elegir calidad, tramos o listas de reproducción opcionales. La cola procesa una descarga a la vez con progreso, cancelación y reintento.
- Un botón «Iniciar sesión con <sitio>» para publicaciones privadas, con el perfil de navegador propio de la app; inicias sesión tú, nunca el asistente.
- Lee una publicación social como texto desde la app o con `read_post`. La app prueba primero su propio perfil de navegador. Si falla, prueba gallery-dl con la sesión guardada solo para X, Instagram, Threads y TikTok. Si la publicación sigue sin estar disponible, prueba Camoufox si está instalado, con un perfil persistente por sitio dentro de la carpeta de sesiones. Carga las cookies de la sesión cuando están guardadas.
- Las actualizaciones automáticas de yt-dlp están activadas por defecto. La app intenta actualizarlo cuando una descarga usa una versión antigua o falla de una forma que apunta a una versión desfasada. Se puede desactivar en Ajustes.
- Las descargas terminadas se pueden guardar como enlaces con la etiqueta `descarga`.
- Cada descarga se abre en la propia lista: el vídeo y el audio con su reproductor y la foto a la vista.

### Vídeo
- **Página de vídeos**: todos los vídeos de la biblioteca en una lista, también los que no se han pasado a texto, cada uno con fotogramas repartidos a lo largo de su tiempo y, si tiene digest, de qué va y sus capítulos. Un fotograma o un capítulo abre el vídeo por ese momento.
- **Ver y leer**: un vídeo guardado se abre con el reproductor, lo que cuenta y sus capítulos cuando hay digest, los fotogramas y la transcripción, donde se puede buscar. La frase que suena se enciende y los tiempos y fotogramas llevan a su momento.
- **Análisis** genera una transcripción buscable con marcas de tiempo (Funes a través de Hoard Link, o faster-whisper local) y fotogramas clave por cambio de escena (hasta 24 por defecto). Analiza una descarga, adjunta un archivo de vídeo a un enlace guardado o indica la ruta de un vídeo local.
- **Digest** guarda un dosier de vídeo por capas para leerlo, hacer preguntas y buscar en él. Puede descargar y transcribir el vídeo, leer el texto en pantalla por OCR y escribir capítulos y un resumen con el modelo del Hub. Las capas disponibles dependen de los servicios configurados. Se puede guardar una copia en una carpeta de exportación. Véase [docs/VIDEO_DIGEST.md](docs/VIDEO_DIGEST.md).
- Abre **GitHub** en un digest listo o parcial para revisar las referencias del texto original y el OCR guardado. Cada cita permite volver a la foto o al fotograma. Las direcciones repetidas comparten una entrada y las recortadas quedan sin enlace. Leer esta capa no consulta GitHub.
- **Publicaciones de fotos**: un carrusel (Instagram, X, Threads…) se digiere foto a foto, con las mismas capas: el texto de la publicación, OCR y descripción de cada foto, un resumen y la foto que traía el enlace (`?img_index=7`) marcada. Las preguntas, la búsqueda y `video_frame` (por número de foto) funcionan sobre él.

### Escuchar
- Narra un artículo guardado (o el digest de un vídeo) con Prospero's Hoard, frase a frase como tarea en segundo plano, con el audio guardado en local.
- Barra de reproducción con pausa, saltos, velocidad y reanudación de posición; una cola ordenada de «escuchar después»; voz elegida según el idioma del enlace o en la página Escuchar. Véase [docs/ESCUCHAR.md](docs/ESCUCHAR.md).

### Sentidos
- Bajo el reproductor de un vídeo guardado, y en la página Sentidos, la onda del sonido enseña dónde hay voz: se pulsa para saltar y se arrastra para elegir un tramo (con la onda enfocada valen las flechas, Mayús+flechas, Espacio y Escape).
- Motor de escucha local opcional (modelos CLAP y AudioSet en CPU) que describe, busca y compara sonidos, mide audio, estima si suena grabado o sintético y dibuja líneas de tiempo y hojas de contacto. Una vez preparado, puede añadir una capa de banda sonora a los digests de vídeo. Prepáralo desde la página Sentidos o con la acción `setup` de `audio_status`. Véase [docs/SENTIDOS.md](docs/SENTIDOS.md).

### Copiloto de Faustus y App Dock
- Con la interfaz web compilada y el servicio de Faustus accesible, el panel común sigue la vista actual y recibe contexto como el enlace abierto, la selección y los valores de formulario sin guardar. Las listas y el lector se refrescan tras un turno y conservan las notas sin guardar.
- Junto a un chat de Faustus, la app registra herramientas de vista (`links_open`, `links_filter`, `links_view`) para que el asistente abra enlaces, aplique filtros y cambie de sección. Véase [docs/COPILOT.md](docs/COPILOT.md).

## Cómo ejecutarlo

Requiere Node.js 22.13 o posterior con `node:sqlite` integrado. El arranque local usa Node.js directamente, sin Docker. La interfaz web está en español y en inglés, según el idioma del navegador, con tema claro y oscuro. Instala las dependencias de Node y compila la interfaz web antes de arrancar el servidor.

```sh
git clone https://github.com/Luissalet/LinksHoard.git
cd LinksHoard
npm install
npm run build
npm start   # http://127.0.0.1:5181
```

El servidor escucha en `127.0.0.1`. Con `npm start`, si el puerto preferido está ocupado, el servidor prueba hasta los 100 puertos siguientes, sin pasar de 65535. Usa `PORT_STRICT=1` para usar solo el puerto preferido. `npm run open` arranca el servidor y abre el navegador en Windows. `npm run dev` ejecuta la API con `node --watch` y Vite (puerto `5173` por defecto para la interfaz). Si defines `LINKS_PORT` al usar cualquiera de los dos scripts, elige un puerto libre.

| Variable | Para qué sirve |
| --- | --- |
| `LINKS_PORT` / `PORT` | Puerto preferido de la API. `LINKS_PORT` tiene prioridad (por defecto `5181`). |
| `VITE_PORT` | Puerto preferido de la interfaz con `npm run dev` (por defecto `5173`). |
| `LINKS_DATA_DIR` | Carpeta de datos (por defecto `<repo>/data`): `links-hoard.db` y `mcp-token`. |
| `LINKS_ALLOWED_HOSTS` | Nombres de host extra aceptados detrás de un túnel, separados por comas, exactos o `*.sufijo`. |
| `LINKS_ALLOW_PRIVATE_URLS=1` | Permite descargar desde esta máquina o tu red; desactivado por defecto. |
| `LINKS_URL`, `LINKS_TOKEN_FILE` / `LINKS_TOKEN` | Puente MCP: URL HTTP local y autenticación. Si la app pasa a un puerto alternativo, indica su dirección efectiva en `LINKS_URL`. |
| `LINKS_MEDIA_DIR` | Carpeta de descargas si no hay una en Ajustes (por defecto `<home>/Downloads/Links Hoard`). |
| `LINKS_YTDLP`, `LINKS_GALLERYDL`, `LINKS_FFMPEG` | Rutas de los programas externos; las variantes `HOARD_*` de toda la familia también valen y prevalecen. |
| `LINKS_FAUSTUS_URL` / `HOARD_FAUSTUS_URL` | Endpoint de Faustus para el copiloto. `LINKS_FAUSTUS_URL` tiene prioridad. `HOARD_COPILOT=0` desactiva el panel. |
| `LINKS_WATCHES=0` | Desactiva el planificador de vigías. |
| `LINKS_RESURFACE=0` | Desactiva el aviso diario «Para leer hoy» del resumen de la familia. |
| `LINKS_CRAWL_RESUME=0` | Deja como interrumpidos los rastreos pendientes al arrancar. |
| `LINKS_VIDEO`, `LINKS_VIDEO_AUTO`, `LINKS_VIDEO_AUTO_DOWNLOAD` | Controlan el análisis de vídeo en segundo plano y las descargas automáticas. |
| `LINKS_VIDEO_MAX_FRAMES`, `LINKS_VIDEO_MAX_UPLOAD_MB` | Fotogramas clave por análisis (por defecto 24) y límite de tamaño para adjuntos (por defecto 500 MiB). |
| `LINKS_DIGEST_EXPORT_DIR`, `LINKS_TESSERACT` | Sustituye la carpeta de exportación de digests y permite indicar el ejecutable local de OCR. |
| `LINKS_WHISPER_MODEL`, `LINKS_PYTHON`, `LINKS_WHISPER_ALLOW_DOWNLOAD=1` | Elige el modelo local de faster-whisper (por defecto `base`) y Python. Permite descargar un modelo que no esté en la caché local. |
| `LINKS_SENTIDOS_VENV`, `LINKS_SENTIDOS_HOME` | Entorno Python y carpeta del motor Sentidos. Las opciones de instalación e inactividad están en [docs/SENTIDOS.md](docs/SENTIDOS.md). |
| `LINKS_MEDIA_AUTO_UPDATE=0`, `LINKS_MEDIA_STALE_DAYS`, `LINKS_MEDIA_TRANSCODE=0` | Desactiva las actualizaciones automáticas, cambia la antigüedad a partir de la cual se actualiza yt-dlp (por defecto 45 días) o desactiva la conversión de vídeo para el navegador. |
| `LINKS_COOKIES_FILE`, `LINKS_SESSIONS_DIR` | Archivo de cookies y carpeta de sesiones de inicio de sesión para publicaciones privadas. |
| `LINKS_LOGIN_BROWSER`, `LINKS_COOKIES_BROWSERS` | Ejecutable del navegador para iniciar sesión y navegadores separados por comas que se prueban para obtener cookies de descarga. |
| `LINKS_CAMOUFOX_PYTHON` | Python que tiene Camoufox (`python -m pip install camoufox` y después `python -m camoufox fetch`); `media_tools` dice si lo encontró. |

Por defecto el servidor acepta los nombres de `Host` `localhost`, `127.0.0.1` y `[::1]`. Añade los nombres de host del túnel a `LINKS_ALLOWED_HOSTS` para acceder por él.

El descargador común comprueba el destino en cada redirección y bloquea por defecto las direcciones privadas y de metadatos. La extracción de un enlace limita la respuesta a 40 MB. Los documentos deben caber dentro de ese límite para poder extraer su texto. El HTML pasa por Readability con una alternativa manual.

## Conexión con Faustus y el Hoard Hub

- Id de app `links`, puerto por defecto 5181; `faustus-plugin.json` es el manifiesto del plugin. Arráncala desde el Hoard Hub o con `npm start`.
- El puente MCP por stdio (`server/mcp.js`, también `npm run mcp`) reenvía las llamadas a la app en marcha sin abrir la base de datos. `GET /api/health` identifica el servicio como `links-hoard`. `GET /api/agent/tools` enumera las herramientas, sus esquemas de entrada y sus sinónimos en castellano. `POST /api/agent/call` recibe `{ "name": "…", "arguments": {} }` y requiere el token Bearer de la app.
- Herramientas MCP para guardar y leer (`save_link`, `list_links`, `search_links`, `read_link`, `read_link_paragraphs`, `ask_link`, `fold_link`, `fold_read`, `translate_link`, `edit_link`, `tag_link`, `mark_link`, `add_highlight`, `page_highlights`, `page_highlight_save`, `page_highlight_remove`, `capture_page`, `refetch_link`, `delete_link`, `list_tags`, `link_digest`, `resurface`, `reading_plan`, `highlights_to_cards`, `import_video_transcript`).
- Herramientas MCP para vigías (`watch_add`, `watch_list_preview`, `watch_list`, `watch_items`, `watch_check`, `watch_dismiss`, `watch_remove`).
- Herramientas MCP para la copia guardada: `page_changes` dice qué ha cambiado y qué depende de ella, `page_update` la pone al día, conserva la leída o vuelve a una anterior.
- Herramientas MCP para mapear y rastrear sitios (`map_site`, `crawl_site`, `crawl_status`, `crawl_delete`).
- Herramientas MCP para descargas y sesiones (`media_download`, `media_status`, `media_cancel`, `media_retry`, `media_probe`, `media_info`, `media_subtitles`, `media_audio_for_asr`, `media_tools`, `media_delete`, `site_sessions`, `site_login`, `site_logout`, `read_post`).
- Herramientas MCP para vídeo (`link_video`, `link_video_analyze`, `link_video_search`, `video_digest`, `video_digest_read`, `video_digests`, `video_ask`, `video_find`, `video_frame`).
- Herramientas MCP para escucha (`listen_link`, `listen_status`, `listen_position`, `listen_queue`, `listen_delete`).
- Herramientas MCP para sonido (`audio_describe`, `audio_match`, `audio_find`, `audio_timeline`, `audio_measure`, `audio_realness`, `audio_sheet`, `audio_status`).
- Al asistente se le indica que resuma o cite un enlace solo a partir del texto que devuelve `read_link` y que diga claramente cuándo una descarga está pendiente o ha fallado.
- Para integrar por HTTP, usa `GET` o `POST /api/links` para listar o guardar enlaces, `GET /api/links/:id` para leer uno y `POST /api/capture` para enviar HTML renderizado o los datos de un documento. Las referencias de arriba recogen las rutas para preguntas, plegado, traducción, digests de vídeo, escucha y Sentidos.
- El manifiesto declara los identificadores de skills `read-later-digest` y `web-to-clean-markdown`.
- Indicador del backend de conocimiento: el ajuste `knowledge.backend` vale `local` (por defecto), `shadow` o `mopple`, y `knowledge.match` vale `strict` (por defecto) o `semantic`; se cambian con `POST /api/settings` y `{ "knowledge": { "backend": "shadow" } }` o `{ "knowledge": { "match": "semantic" } }` (se validan juntos; un valor desconocido responde 400 y no guarda nada). `local` no cambia nada. En `shadow`, `search_links` sigue respondiendo desde la base de datos local y la misma consulta (solo primeras páginas) se envía también en segundo plano (un trabajador, cola de 16, 5 s de límite) a Mopple's Hoard, restringida a lo que importó Links (ítems `hoard://links/` de tipo `link`, `digest` y `document`, esfera personal). Cada comparación se añade, solo con ids, recuentos, tiempos y un hash corto de la consulta (sin texto de la consulta, títulos, URL ni texto), a `mopple-shadow.jsonl` en la carpeta de datos, con un tope de 2000 líneas. `GET /api/health` y `GET /api/settings` informan de un bloque `knowledge` (`backend`, `effective`, `match`, `comparisons`, `mean_overlap`, `mean_local_recall` (parte de la página local que Mopple también encontró), `errors`, `last_error`, `mopple_reachable`, `dropped` y los contadores de `mopple` de abajo).
- Fila del registro en sombra (`mopple-shadow.jsonl`, un objeto JSON por línea, con las claves en este orden): `ts` (segundos), `query_sha` (los 12 primeros caracteres hexadecimales del SHA-256 de la consulta recortada y en minúsculas) y `query_len` (nunca la consulta), `filtered`, `lane` (`text`: palabras; `phrase`: lleva comillas dobles; `url`: un enlace; `symbols`: sin letras ni cifras; solo `text` puede responderlo Mopple en modo `mopple`), `local_ids`, `mopple_ids`, `overlap_at_k`, `local_recall` (parte de la primera página local que la respuesta central también lista; `null` si esa página está vacía o la llamada falló), `k`, `missing_in_mopple`, `missing_in_local`, `unmapped_mopple_uris`, `local_ms`, `mopple_ms`, `error`. Todas las llamadas a la memoria central pasan por el cliente común (`knowRecall`).
- En `mopple` con `match` `strict`, `search_links` se comporta como la búsqueda local: a Mopple se le pide `match: "all"` y `order: "recent"`, 500 resultados por llamada con `offset` hasta leer toda su lista (como mucho 1000 resultados; una consulta más amplia conserva la respuesta local, motivo `wide`), dejando fuera el propio Mopple los fragmentos que la búsqueda local nunca lee (`locator_prefix_not`: capas de digestión `layer:`, etiquetas de sonido `a<n>`, texto en pantalla `v<n>`, pliegues `fold:`, traducciones `translation:`); cada resultado se traduce a su enlace (una digestión o un documento cuentan como su enlace), los enlaces que ya no existen en local se descartan, el resto se comprueba contra el índice local con las reglas locales (la frase exacta en los campos del propio enlace o en un mismo segmento de transcripción, lo que descarta coincidencias solo en capas de la digestión, texto en pantalla, etiquetas de sonido, pliegues o traducciones, y palabras sueltas que no forman la frase), se ordena por la fecha de guardado local (lo más reciente primero) y se corta con `offset` y `limit`. Después se compara con la respuesta local (ya calculada): si difieren el total o la página (normalmente, un enlace que Mopple aún no ha importado) se sirve la local, motivo `count_mismatch` o `page_mismatch`. Así, en `strict` la respuesta es siempre idéntica a la local. Con `semantic` responde la recuperación clásica de Mopple como antes (palabras con O, significado y enlaces del grafo, orden de Mopple, una ventana de `offset + limit` resultados, como mucho 100; `total` cuenta los enlaces de esa ventana y puede incluir enlaces que la búsqueda local no encuentra). En ambos, si Mopple falla, tarda más de 2,5 s o no encuentra nada donde la búsqueda local sí, se sirve la respuesta local y se cuenta (`fallbacks`, `last_fallback_reason`, `fallback_reasons` por motivo); una URL, una consulta sin letras ni dígitos o con comillas dobles se queda en local (`local_only`). El bloque informa entonces también de `served_by_mopple`, `last_mopple_ms`, `last_mopple_calls`, `timeout_s`, y `mean_local_recall` pasa a ser la parte de la página local que contenían las respuestas de Mopple; en este modo no se registra ninguna comparación. La lista REST (`GET /api/links?q=`) y todas las escrituras siguen siendo locales.
- `search_links` admite `offset` (0 por defecto) y responde `{ total, items, fts_enabled, offset, next_offset }`; `next_offset` es null en la última página. Por `/api/agent/call` (puente MCP y Hub) las respuestas tienen un tope de 20 KB: una respuesta de lista que no cabe se corta elemento a elemento con el `fitItems` común (todas las herramientas lo declaran) y lo dice con `truncated: true`, `returned`, `total`, el siguiente `offset` (`search_links`) o `cursor` (`list_links`) y un `hint` con la llamada que trae el resto.

## Estructura del proyecto

| Ruta | Contenido |
| --- | --- |
| `server/` | Servidor Node: API, extracción, vigías, rastreos, descargas, vídeo, escucha, puente MCP |
| `client/` | Interfaz web (Vite) |
| `sentidos/` | Motor de escucha en Python |
| `extension/` | Extensión de navegador que manda la pestaña actual a la app |
| `docs/` | Referencias de funciones |
| `scripts/` | Scripts auxiliares |
| `tests/` | Pruebas |
| `data/` | Base de datos local y token (ignorado por git) |
| `faustus-plugin.json` | Manifiesto del plugin de Faustus |

## Desarrollo

```sh
npm test
npm run build
```

Las pruebas usan carpetas de datos temporales, un servidor HTTP local para los casos, un Hub simulado y scripts simulados de yt-dlp, gallery-dl y ffmpeg. Las notas de diseño están en [DESIGN.md](DESIGN.md).

La base de datos por defecto (`data/links-hoard.db`, SQLite con WAL) guarda enlaces, subrayados, vigías, la lista de descargas y los ajustes. Los archivos multimedia se guardan en la carpeta de descargas. Consulta [LICENSE](LICENSE) para los detalles de la licencia.
