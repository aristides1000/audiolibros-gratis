# VoxStudio TTS — Lector de Texto a Voz Inteligente ✨ Gratis ✨

> **VoxStudio TTS** es una aplicación web moderna y ligera de síntesis de voz (Text-to-Speech) construida con JavaScript puro y la API nativa `Web Speech`. Permite convertir cualquier texto escrito o pegado en locución natural directamente en el navegador, con control de velocidad en tiempo real (`0.5x` a `2.5x`), atajos de teclado inteligentes y privacidad total sin envío de datos a servidores externos.

![HTML5](https://img.shields.io/badge/html%205-E34F26?style=for-the-badge&logo=html5&logoColor=E34F26&logoSize=auto&labelColor=white) ![CSS3](https://img.shields.io/badge/css%203-1572B6?style=for-the-badge&logo=css3&logoColor=1572B6&logoSize=auto&labelColor=white) ![TailwindCSS](https://img.shields.io/badge/tailwindcss-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=06B6D4&logoSize=auto&labelColor=black) ![JavaScript](https://img.shields.io/badge/javascript-F7DF1E?style=for-the-badge&logo=javascript&logoColor=F7DF1E&logoSize=auto&labelColor=black) ![Git](https://img.shields.io/badge/git-F05032?style=for-the-badge&logo=git&logoColor=F05032&logoSize=auto&labelColor=white) ![GitHub](https://img.shields.io/badge/github-181717?style=for-the-badge&logo=github&logoColor=181717&logoSize=auto&labelColor=white) ![VS Code](https://img.shields.io/badge/visual%20studio%20code-007ACC?style=for-the-badge&logo=visualstudiocode&logoColor=007ACC&logoSize=auto&labelColor=white)

![screenshot](./app_screenshot.png)

### ✨ Características Principales

- **Editor Amplio con Atajos de Teclado:** Presiona `Enter` para iniciar la lectura inmediatamente o `Shift + Enter` para insertar nuevos párrafos y saltos de línea.
- **Control de Velocidad en Vivo (`0.5x` — `2.5x`):** Ajusta la rapidez de lectura mediante botones de incremento/disminución (`+` / `−`), un control deslizante (*slider*) o el botón de restablecimiento rápido (`1.0x`). Al cambiar la velocidad durante la lectura, la reproducción continúa fluidamente desde la palabra actual.
- **Selector Inteligente de Voces:** Detecta y ordena automáticamente las voces disponibles en el sistema, priorizando las voces en español (`es-*`) seguidas del resto de idiomas.
- **Controles Completos de Reproducción:** Botones dedicados para **Leer / Enviar**, **Pausar / Reanudar** y **Detener**, acompañados de un indicador de estado visual y barra de progreso palabra por palabra.
- **Métricas en Tiempo Real y Privacidad Local:** Contador dinámico de palabras y caracteres. Todo el procesamiento ocurre 100 % en el navegador del usuario sin dependencias de backend ni APIs de pago.

## Built With

- **HTML5** (Estructura semántica de archivo único)
- **CSS3 / Tailwind CSS** (Diseño responsivo y tema oscuro moderno vía CDN)
- **JavaScript (ES6+)** (Lógica de estado, eventos de teclado y control de flujo)
- **Web Speech API (`window.speechSynthesis`)** (Motor nativo de síntesis de voz del navegador)
- **Google Fonts (Inter)** (Tipografía de interfaz)

## Live Demo

[Live Demo Link](https://aristides1000.github.io/texto-a-voz-online-gratis/) *(Actualiza este enlace una vez actives GitHub Pages)*

## Getting Started

Este proyecto no requiere compilación, servidores backend ni instalación de paquetes externos (`npm`/`node`). Para obtener una copia local y ejecutarla, sigue estos sencillos pasos:

### Prerequisites

- Un navegador web moderno compatible con `SpeechSynthesis` (Google Chrome, Microsoft Edge, Firefox, Safari o Brave).
- Tener instaladas voces de síntesis de texto en tu sistema operativo (Windows, macOS o Linux).

### Setup

Clona este repositorio en tu máquina local:

```bash
git clone https://github.com/aristides1000/voxstudio-tts.git
cd voxstudio-tts
```

### Usage

1. Abre el archivo `lector_tts.html` (o `index.html` si lo renombras) haciendo doble clic sobre él o mediante una extensión como **Live Server** en Visual Studio Code.
2. Selecciona la voz de tu preferencia en el menú desplegable superior.
3. Escribe o pega el texto que deseas escuchar en el área principal (o haz clic en **"Texto de ejemplo"**).
4. Presiona la tecla **`Enter`** o haz clic en **"Leer / Enviar"**.
5. Utiliza los controles **`−`**, **`+`** o el deslizador para modificar la velocidad de lectura en cualquier momento.

### Deployment

Puedes desplegar esta aplicación gratuitamente en minutos usando **GitHub Pages**:

1. Renombra `lector_tts.html` a `index.html` en la raíz del repositorio.
2. Ve a **Settings > Pages** en tu repositorio de GitHub.
3. En la sección **Build and deployment**, selecciona la rama `main` y la carpeta `/ (root)`, luego haz clic en **Save**.

## Authors

👤 **Arístides José Molina Pérez**

- GitHub: [@aristides1000](https://github.com/aristides1000)
- Twitter: [@aristides_1000](https://twitter.com/aristides_1000)
- LinkedIn: [LinkedIn](https://www.linkedin.com/in/aristides-molina/)

## 🤝 Contributing

Contributions, issues, and feature requests are welcome!

Feel free to check the [issues page](../../issues/).

## Show your support

Give a ⭐️ if you like this project!

## Acknowledgments

- Documentación oficial de [MDN Web Docs — Web Speech API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API).
- Iconografía SVG inspirada en Heroicons.

## 📝 License

This project is [CC0 1.0 Universal](LICENSE) licensed.