# De Texto a Voz ✨ Gratis ✨ — TTS Studio

> Aplicación web de síntesis de voz (**Text-to-Speech**) construida con **React 18**, **Vite 6** y la API nativa `Web Speech`. Permite leer textos pegados o PDFs locales con resaltado sincronizado palabra por palabra, explorar un catálogo de libros conectado a Open Library, Google Books y el repositorio estático `libros-txt-vol1`, guardar el progreso de lectura por libro y capturar audio a MP3 en Windows.

![React](https://img.shields.io/badge/React-18.3-61DAFB?style=for-the-badge&logo=react&logoColor=black) ![Vite](https://img.shields.io/badge/Vite-6.0-646CFF?style=for-the-badge&logo=vite&logoColor=white) ![Vitest](https://img.shields.io/badge/Vitest-5.1-6E9F18?style=for-the-badge&logo=vitest&logoColor=white) ![ESLint](https://img.shields.io/badge/ESLint-10-4B32C3?style=for-the-badge&logo=eslint&logoColor=white) ![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-Live-222222?style=for-the-badge&logo=githubpages&logoColor=white)

![screenshot](./app_screenshot.png)
![screenshot](./app_screenshot_2.png)

## ✨ Características Principales

### 🔊 Lector de Texto a Voz (`Lector`)
- **Resaltado sincronizado palabra por palabra:** División automática por oración válida dentro del límite configurado (por defecto `600` caracteres) para resincronizar el cursor amarillo en cada punto.
- **Manejo inteligente de puntuación y símbolos:**
  - Excluye comillas y paréntesis de apertura/cierre (`«`, `»`, `“`, `”`, `(`, `)`) del resaltado amarillo y aplica una pausa dedicada para comillas (`pauseQuoteMsAt1x: 140 ms`).
  - Conserva puntos internos en nombres técnicos (por ejemplo, `config/database.yml`) sin cortar el bloque ni insertar pausas indebidas.
  - Limpia formato Markdown incluso pegado a paréntesis o comillas (ej. `(*active recall*)`) y convierte flechas (`→`, `⇒`, `➜`, `➔`, `->`) a lectura natural (`" a "`).
- **Tarjeta del libro activo:** Al cargar un libro desde el catálogo, muestra su portada, título, autor, año y porcentaje de avance guardado justo encima del editor, con botones para **Desde el inicio** y ocultar la tarjeta (`✕`).
- **Progreso independiente por libro:** Guarda automáticamente la posición de lectura de cada libro en `localStorage` (`voxstudio_book_progress_v1`) para retomar exactamente donde quedaste al volver a abrirlo.
- **Control de velocidad en vivo (`0.5x` — `2.5x`) y voces:** Selector de voces priorizando español (`es-*`), tamaño de fuente ajustable (`13px` — `34px`), auto-scroll y tamaño de bloque configurable (`10` — `600` caracteres).
- **Atajos de teclado:**
  - `Enter`: iniciar lectura desde la posición del cursor (o pausar/reanudar cuando ya está leyendo).
  - `Shift + Enter`: insertar salto de línea.
  - `Ctrl + Shift + Enter`: limpiar, pegar del portapapeles y comenzar a leer.
- **PDF local y captura a MP3:** Extracción de texto de PDFs arrastrando el archivo o usando el selector local, y modal guiado de captura a MP3 compatible con navegadores Chromium en Windows.

### 📚 Catálogo de Libros (`Libros`)
- **Vistas separadas instantáneas:** Alterna entre **Lector** y **Libros** desde la barra superior sin recargar la página ni perder filtros, resultados ni la lectura activa.
- **Fuentes combinadas:** Consulta **Open Library** y **Google Books**, ordena por rating (sin rating al final), traduce categorías al español, incluye palabra aleatoria y carga infinita.
- **Integración con `libros-txt-vol1`:** Coincidencia estricta por título y autor; si el libro existe en el repositorio TXT aparece **`▶ Escuchar TXT`** para abrirlo al instante en el lector. En caso contrario, ofrece búsqueda asistida con IA en Google (`IA + PDF ↗`).
- **Botón `Formato`:** Copia el nombre estandarizado `Titulo--autor--año` para facilitar la carga de nuevos PDFs en el repositorio de libros.

## 🏗️ Estructura del Proyecto

```text
texto-a-voz-online-gratis/
├── .github/workflows/deploy.yml   # Despliegue automático en GitHub Pages
├── index.html
├── src/
│   ├── App.jsx                    # Estado global, vistas Lector/Libros y progreso por libro
│   ├── components/
│   │   ├── BooksCatalog.jsx       # Buscador, filtros, tarjetas y match con repo TXT
│   │   ├── CaptureGuideModal.jsx  # Guía de captura de audio a MP3
│   │   ├── ControlsPanel.jsx      # Reproducción, velocidad, voces y carga PDF
│   │   ├── EditorPanel.jsx        # Editor con resaltado sincronizado y drag & drop
│   │   └── Navbar.jsx             # Navegación Lector/Libros e indicador de estado
│   ├── config/constants.js        # Claves de storage, límites y constantes de sincronización
│   ├── hooks/
│   │   ├── useMp3Capture.js       # Captura de audio de pestaña y exportación MP3
│   │   └── useSpeechEngine.js     # Cola SpeechSynthesis y loop de sincronización
│   ├── services/
│   │   ├── booksApi.js            # Open Library y Google Books (incluye extracción de año)
│   │   ├── pdfService.js          # Extracción de texto desde archivos PDF locales
│   │   └── txtRepoService.js      # Lectura del índice JSON de libros-txt-vol1
│   └── utils/
│       ├── bookUtils.js           # Traducciones, deduplicación y buildBookFilename
│       ├── chunking.js            # Segmentación por oración y spans de resaltado
│       └── textUtils.js           # Limpieza de emojis, Markdown, flechas y HTML
├── eslint.config.js
├── package.json
└── vite.config.js
```

## 🚀 Demo en Vivo

- **Aplicación:** https://aristides1000.github.io/texto-a-voz-online-gratis/
- **Repositorio de libros TXT:** https://github.com/aristides1000/libros-txt-vol1

## 🛠️ Desarrollo Local

### Prerrequisitos
- Node.js 18+ y npm.
- Navegador moderno con soporte para `SpeechSynthesis` (Chrome, Edge, Brave, Firefox o Safari).

### Instalación y comandos

```bash
git clone https://github.com/aristides1000/texto-a-voz-online-gratis.git
cd texto-a-voz-online-gratis
npm install
```

| Comando | Descripción |
| --- | --- |
| `npm run dev` | Inicia el servidor local de desarrollo con Vite. |
| `npm run build` | Genera el build de producción en `dist/`. |
| `npm run preview` | Previsualiza localmente el build de producción. |
| `npm run lint` | Ejecuta ESLint sobre todo el proyecto. |
| `npm test` | Ejecuta la suite de pruebas con Vitest. |

## 📦 Despliegue

El despliegue a **GitHub Pages** se realiza automáticamente mediante `.github/workflows/deploy.yml` al hacer `git push` a la rama principal.

## 👤 Autor

**Arístides José Molina Pérez**
- GitHub: [@aristides1000](https://github.com/aristides1000)
- LinkedIn: [aristides-molina](https://www.linkedin.com/in/aristides-molina/)

## 📝 Licencia

Este proyecto está bajo la licencia [CC0 1.0 Universal](LICENSE).