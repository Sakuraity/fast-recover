[简体中文](./README.md) · [English](./README.en.md) · [日本語](./README.ja.md) · [한국어](./README.ko.md) · **Español**

# Fast Recover

**[↓ ZIP para Chrome](https://github.com/Sakuraity/fast-recover/raw/refs/heads/main/Fast-Recover-Chrome.zip)**　·　**[↓ ZIP para Edge](https://github.com/Sakuraity/fast-recover/raw/refs/heads/main/Fast-Recover-Edge.zip)**

Un foro ha cambiado de dominio. Los enlaces antiguos ya no funcionan, pero aún tienes varias publicaciones abiertas en el navegador. **No recargues esas pestañas ni actives las que estén en suspensión.** Si todavía ves los títulos, puedes usarlos para buscar las publicaciones en el sitio nuevo.

Selecciona las pestañas e indica la nueva dirección del foro. Fast Recover busca cada título por separado. Si hay una sola coincidencia, abre la publicación justo a la derecha de la pestaña original y mantiene ambas abiertas.

![Ejemplo con dos publicaciones del foro, Exportar favoritos y Agrupar pestañas. Cada pestaña original tiene a su derecha otra con el mismo título en el sitio nuevo.](./docs/images/tabs-es.svg)

*En la ilustración, las dos pestañas nuevas están marcadas en verde. En el navegador, fíjate en el dominio de la barra de direcciones para distinguirlas.*

## Descarga e instalación

Usa **el navegador de escritorio y el perfil donde siguen abiertas las pestañas**. Chrome y Edge mantienen sus pestañas y copias de seguridad por separado. Los dos ZIP tienen el mismo contenido. Solo necesitas uno.

| Guía oficial | Abrir en una pestaña nueva |
| --- | --- |
| [Chrome ↗](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) | `chrome://extensions/` |
| [Edge ↗](https://learn.microsoft.com/es-es/microsoft-edge/extensions/getting-started/extension-sideloading) | `edge://extensions/` |

1. Descomprime el ZIP en una carpeta que vayas a conservar.
2. Abre la página de extensiones de la tabla y activa el modo de desarrollador. Pulsa **Cargar descomprimida** en Chrome o **Cargar desempaquetada** en Edge.
3. Selecciona **la carpeta que contiene directamente `manifest.json`**. Si ves el archivo en gris, elige la carpeta actual.

![Ejemplo para Chrome. Descomprime el ZIP y selecciona la carpeta Fast-Recover-Chrome marcada en verde. Dentro debe aparecer manifest.json.](./docs/images/folder-es.svg)

Las ilustraciones están en español. La interfaz de la extensión está en **chino simplificado**. Los pasos incluyen los nombres de los botones tal como aparecen en pantalla.

> **Guarda primero los títulos.** Desde una pestaña nueva, abre **找回页面** en la barra de herramientas. Pulsa **从标签页选** (Elegir pestañas), permite el acceso, elige el dominio anterior, borra el filtro y pulsa **导出标题 TXT** (Exportar títulos). Comprueba el archivo. Esta operación solo lee los títulos de las pestañas, sin visitar los enlaces antiguos.

## Recuperar varias publicaciones

1. **Selecciona las pestañas.** Pulsa **批量找回** (Recuperar en lote), elige el dominio anterior, marca las publicaciones y pulsa **下一步** (Siguiente). Puedes cambiar el filtro sin perder la selección. Cambiar de dominio la borra.
2. **Revisa los términos de búsqueda.** Con **去掉站名** (Quitar nombre del sitio), «Exportar favoritos - Foro técnico» se convierte en «Exportar favoritos». Puedes editar cada línea o indicar qué nombre quitar en **指定要去掉的站名**.
3. **Indica la nueva dirección.** Pega el nuevo dominio o la URL del buscador en **新站地址**. Pulsa **开始逐个搜索** (Buscar una por una) y permite el acceso al nuevo sitio cuando se solicite.

![A la izquierda se eligen dos de tres pestañas. A la derecha se revisan los títulos y se escribe la nueva dirección junto al globo.](./docs/images/batch-es.png)

Puedes cerrar el panel mientras el navegador siga abierto. Vuelve a abrirlo para ver el progreso o pulsa **完成当前项后停止** para detener la búsqueda al terminar la publicación actual. Si hay varios resultados, no hay coincidencias o necesitas iniciar sesión, revisa la pestaña marcada como **待查看**.

**¿Solo buscas una publicación?** Pulsa **从标签页选** o pega un título guardado. Escribe la nueva dirección y pulsa **在新站搜索** (Buscar en el sitio nuevo). La extensión no consulta el historial de navegación. Tú indicas el nuevo dominio.

## Compara antes de cerrar las pestañas

**La búsqueda deja abiertas las pestañas originales.** Si todas las publicaciones se abren automáticamente, pulsa **核对新旧帖子** (Comparar publicaciones). Autoriza el acceso al sitio anterior para comparar en tu dispositivo el título, el texto, los enlaces y las imágenes legibles de cada publicación principal.

- Si algo no coincide, una pestaña está en suspensión, no se puede leer una página o se detectan cambios sin guardar, se conservan todas las pestañas. Guarda aparte los borradores, las respuestas y los adjuntos importantes. La comparación no cubre todo el contenido.
- Si todo coincide, revisa la lista y pulsa **确认关闭 N 个旧标签页** (Cerrar N pestañas antiguas). La extensión vuelve a comparar, guarda los títulos en tu dispositivo y comprueba que puede leerlos. Solo entonces cierra las pestañas originales seleccionadas. Si la copia falla, no cierra ninguna.
- Pulsa **保留旧页并完成** para terminar y conservar las pestañas originales. Se eliminan las asociaciones del lote sin crear una copia automática.

En **标题备份** (Copias de títulos), abajo a la derecha, puedes copiar, exportar o borrar un lote o todas las copias. Solo se guardan los títulos y la fecha y hora de la copia. No se puede restaurar el texto de la publicación. Borrar las copias no afecta a las pestañas ni a los TXT exportados.

## Preguntas frecuentes

<details>
<summary><strong>La búsqueda se queda en la página de inicio</strong></summary>

Busca `fr123` manualmente en el nuevo sitio. Si aparece en la URL de los resultados, pega la **URL completa** en **新站地址**. Por ejemplo, `/search?keyword=fr123` se guarda como `/search?keyword={q}`. No pegues direcciones con credenciales ni claves personales.

Si la dirección no cambia, prueba la página que contiene el buscador. Si hay redirecciones, usa la dirección final. Es posible que tengas que iniciar sesión, resolver un CAPTCHA o usar un buscador especial de forma manual.

**未提交** significa que la búsqueda no se envió. Pulsa **重选未提交项**, revisa los títulos y vuelve a intentarlo en pestañas nuevas. Si ves **待查看**, comprueba antes los resultados porque la búsqueda puede haberse enviado. **已跳过** indica que la pestaña original se cerró, cambió de dirección o no se pudo abrir otra pestaña. Al hacer clic o desplazarte por los resultados, se detiene la selección automática.

</details>

<details>
<summary><strong>Falta el manifiesto o quiero actualizar la extensión</strong></summary>

Descomprime el ZIP y entra en la carpeta interior si hace falta, hasta ver `manifest.json`. Si descargaste el código fuente, elige la carpeta raíz del proyecto o `extension/`.

Antes de actualizar, termina el lote y exporta los títulos importantes. Reemplaza los archivos en la misma carpeta y recarga solo **Fast Recover** desde la página de extensiones. Cerrar el navegador o recargar la extensión interrumpe el lote. Desinstalarla puede borrar las copias locales.

</details>

<details>
<summary><strong>Permisos y privacidad</strong></summary>

Al abrir la extensión, puede leer la página actual. Para listar las pestañas de ventanas normales necesita acceso a las pestañas. Solicita por separado el acceso al sitio nuevo para buscar y al anterior para comparar. Puedes revisar los permisos en el navegador. No admite ventanas de incógnito ni InPrivate.

El sitio que indiques recibe los términos de búsqueda. Fast Recover no utiliza servicios externos de búsqueda ni de análisis. Los ajustes y las copias se guardan en el perfil actual. El progreso, las asociaciones de pestañas y las reglas de nombres solo duran una sesión. El texto de las publicaciones se compara en la memoria del dispositivo y no se guarda ni se sube a ningún servidor.

</details>

<details>
<summary><strong>Desarrollo y pruebas</strong></summary>

El código está en `extension/`. Con Node.js 22 o posterior, ejecuta `npm install`, `npm test` y `npm run package` desde la raíz del proyecto. Para crear los paquetes necesitas `zip` y `unzip`.

Usa `npm run test:chrome` o `npm run test:edge` con el navegador correspondiente instalado. `npm run test:browsers` ejecuta ambas pruebas en perfiles temporales con páginas locales de ejemplo. Excluye de los commits `test-results/`, los perfiles del navegador, los títulos exportados y los registros de los sitios.

</details>
