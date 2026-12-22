# Links Hoard

## App Dock

When opened beside a Faustus chat, this page registers `links_open`, `links_filter`, `links_view` through `window.HoardApp`. These tools resolve records by id or unique name, apply the app's filters and switch sections. Ambiguous names return candidates. The current reading section and the selected or open link are reported. Text, tag and site filters use the normal saved-link lists.

`dock/changed` refreshes the mounted views without a page reload. Existing pending form fields are retained by the app's refresh handlers. The standalone interface continues to use its normal routes and controls. The Dock tools are exposed through the host's `app_view` and `app_act`; the existing backend tool catalogue is unchanged.

## Plegar and bilingual reading

Faustus reads a long saved text (web page, PDF, DOCX, EPUB, arXiv paper) level by level instead of all at once: `fold_link` writes the generated levels once with the Sparks model through the Hub (key idea per section, one line per section, theme map) and reports what each level costs in tokens; `fold_read` returns one level, 5 to 1, for the whole text or one section, as markdown with `[¶n]` paragraph marks. Levels 1-2 are literal and need no model; 3-5 are generated and say so. `translate_link` returns paragraphs with their stored translation into a chosen language, translating the missing ones. Details in [docs/FOLD.md](docs/FOLD.md).

## Photo posts and post reading

`video_digest_read` with `level="repositories"` groups GitHub references in saved screen OCR and the source post. Inspect `repositories[].citations` for the quote, photo or frame time. Open the saved frame through the digest files endpoint when `file` is present, or use `video_frame`. Truncated references have a null URL. A complete address is still unverified. No network request or new OCR is needed.

`video_digest` also takes a carousel of photos (Instagram, X, Threads): it collects the pictures (the post's own listing, or the originals through gallery-dl with the saved session), reads each one (caption, OCR, a description by the Sparks vision model) and returns the same layered dossier, one chapter per photo, with the photo the link opened (`?img_index=7`) marked. `video_digest_read` cuts by photo numbers, `video_frame` returns one photo by number (no number: the opened one), `video_find` names the photo of a hit and `video_ask` cites the caption (`p0`) and each photo's text (`v3`). The speech service is started through the Hub by starting Talos's Hoard, which holds Funes, and waited for.

`read_post` tries the Chromium profile of Links, then gallery-dl with the saved session, then Camoufox when `media_tools` reports it installed (a Firefox without automation traces, one persistent profile per site under `sessions/camoufox`, fed the saved session's cookies); `via` in the answer says which one read the post.

## Biblioteca y familia

`preview_link` devuelve el comienzo del texto guardado y su dirección exacta. Consultar la vista previa conserva el estado de lectura.

`reading_collections` crea, renombra u organiza grupos de lecturas. Una colección tiene su propia URI `hoard://links/collection/<id>` y mantiene el orden de sus entradas. `file_reading_collection` archiva un dossier con extractos y direcciones exactas y devuelve la URI del documento. Con una colección idéntica devuelve el dossier guardado.

`context_pack` junta varias lecturas en un texto con el que empezar: de una colección (`collection`, cuyo `prompt` abre el paquete) o de una lista de `ids`. `detail` elige qué trae cada lectura, `question` trae primero los párrafos que hablan de eso y `budget_tokens` reparte el tamaño sin que una lectura larga deje fuera a las demás. `items` dice qué aportó cada una y si quedó recortada. `reading_collections` crea una colección ya llena con `create.links` y guarda sus indicaciones en `prompt`.

Las herramientas que abren una ventana en el escritorio lo declaran con la anotación `opensWindow` (hoy, `site_login`): no las llames si la persona no lo ha pedido. `links_link_health` comprueba la conexión sin leer la biblioteca.

`find_in_reading` busca una frase dentro de una lectura y sus traducciones guardadas. Devuelve los párrafos en orden con direcciones exactas y cursor para seguir buscando.

`find_family_references` busca por texto en la memoria central o resuelve una dirección de familia. `reading_references` enumera, vincula o quita referencias exactas de una lectura. El lector abre las fichas por el Hub.

`reading_from_reference` recibe un sobre v1 con una ficha de origen y una URL en `payload.url`. Puede incluir `title`, `origin_title` y `note`. Devuelve la referencia del enlace guardado y `family_delivery_get` recupera el recibo. El lector conserva los orígenes, con sus localizadores y revisiones.

`reading_queue` enumera y organiza la cola manual de la Bandeja. Puedes añadir, mover o quitar enlaces. Cada entrada devuelve su dirección de lectura.

`reading_point` marca, consulta o borra el punto de lectura de un enlace. La Bandeja lista los últimos y abre el párrafo que siga presente tras una nueva extracción. Si la coincidencia literal dejó de ser única, ofrece abrir el lector desde el inicio.

`saved_link_searches` guarda una consulta con nombre, sección y filtros, enumera las guardadas o quita una por su identificador. Cada entrada devuelve su dirección en la biblioteca.

`search_highlights` busca citas por texto, nota o título. Devuelve direcciones exactas y admite `format: "markdown"`. `update_links_batch` etiqueta, archiva, restaura o cambia el estado de lectura de un conjunto de enlaces. `import_links` importa listas de URL y marcadores. `list_links` admite `favorite` antes de paginar. `save_link` devuelve la dirección de familia de la lectura al guardarla.

`page_highlights {url}` da los subrayados hechos en una web, con su nota, su color y su sitio en ella; `page_highlight_save` guarda uno (y la página, si no estaba) y `page_highlight_remove` lo quita. `capture_page {url, html | data_base64}` guarda la página tal como la muestra el navegador. Son las que usa la extensión del Hub.

`reading_passages` consulta y modifica la selección ordenada de pasajes exactos de una lectura. `reading_delivery_targets` lista proyectos y cuadernos disponibles. `reading_deliveries` envía los pasajes a un cuaderno o a una hipótesis con las referencias y revisiones originales. Puede recuperar un recibo por su identificador y reintentar la misma entrega. La API y el lector comparten las operaciones y los recibos persistentes.

`publish_reading` publica una lectura y sus subrayados bajo las mismas URI que el importador, e informa de qué confirmó la memoria. `file_reading` archiva el texto extraído como documento y devuelve la URI del documento y la de la lectura original.

`GET /api/family/related` toma el título del enlace guardado y consulta la memoria central en la esfera personal, excluyendo Links. El lector conserva la sección común y tramita las aperturas por el Hub.

## Abrir por URI

`x-family.open` resuelve enlaces, documentos y resúmenes hacia el lector. Los localizadores de párrafo y los segmentos `s<n>` abren el lugar correspondiente. `hoard://links/highlight/<id>` selecciona el subrayado. Las direcciones que llegan por el Hub conservan el estado de lectura. Los localizadores de traducción enfocan la traducción guardada cuando existe y llevan al párrafo de origen cuando falta. Capas, sonidos, texto en pantalla y plegados llevan a la lectura.

`GET /api/family/milestones?from=&to=&about=` contesta qué se hizo entre dos fechas, para el anuario del Hub: páginas leídas con su pasaje subrayado y el ritmo de cada colección.
