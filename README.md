# Registro de tapas — iPhone (Expo Go)

Versión para iPhone de la app Android **"Registro de tapas"** (`~/AndroidStudioProjects/zebra`). Hace lo mismo:

- **Envasado y Tapado:** fotografía la etiqueta de la caja (o elige una foto de la **galería**) y la lee **en el propio
  iPhone**, sin servidor (YOLO11n + PaddleOCR, los mismos modelos y umbrales que el Zebra). Llena O/P, lote, fecha de
  elaboración y caja; el operario completa el control y guarda.
- **Preforma:** "Reconocer" lee la etiqueta del pallet con una foto (cámara o galería) y llena formato, fecha de materia
  prima, resina, lote y cantidad; "Escanear código" lee el código de barras, que trae solo el número del pallet (SSCC).
  Se pueden usar en cualquier orden. Un código distinto al ya leído es otro pallet: limpia el formulario y avisa. El FIFO no
  está en la etiqueta y se escribe a mano.
  - Los valores se traducen a las opciones de la hoja "Listas" ("RC78" → "Jade RC78"). Si la opción no existe, la casilla
    queda vacía con el aviso "agrégalo a la hoja Listas". Las listas se leen al abrir la pantalla: después de agregar una
    opción, cierra y vuelve a abrir la app.
  - "Revisar" marca lo que el lector no leyó o leyó con dudas, hasta que se cambia el valor.
- **Registros:** consulta las hojas `tapado` y `preforma`. Un registro equivocado se corrige en la planilla.
- Guarda en la **misma planilla de Google** y con el mismo Apps Script, que debe estar en la **versión 4**. "Guardar" responde al instante: el
  registro queda en una cola en el teléfono (`cola.json`) y se envía en segundo plano, con reintentos si no hay red.
- La URL y la clave de la planilla no van en la app. Se configuran una vez en el teléfono, a mano o leyendo un QR con la
  cámara, y se guardan en el **Llavero de iOS**.

## Cómo se usa (gratis, sin Mac)

1. En el iPhone, instala **Expo Go** desde la App Store.
2. En el PC:

   ```bash
   cd ~/Desktop/zebra_ios
   npm install
   npx expo start
   ```

   Si el iPhone y el PC no están en la misma red WiFi (o la red bloquea la conexión), usa un túnel:

   ```bash
   npx expo start --tunnel
   ```

3. Escanea con la **cámara del iPhone** el código QR que muestra la terminal. Se abre en Expo Go.
4. La primera vez se abre el diálogo **Planilla**: pega la URL del Web App (`https://script.google.com/macros/s/…/exec`)
   y la clave (menú de la planilla "Registro de tapas › Ver clave de acceso"), o léelas desde un QR.

Al abrirse, la app carga el lector en unos segundos ("Preparando el lector…"). Cada etiqueta de tapas tarda ~2 s.
El modelo de preforma (10,9 MB) se carga recién al abrir esa pantalla.

### Limitaciones de Expo Go

- La app vive dentro de Expo Go. Para abrirla, el PC debe estar corriendo `npx expo start`. Para no depender del PC se
  puede publicar con **EAS Update** (`npx eas-cli@latest update`, con cuenta gratuita de Expo). Antes de contar con eso,
  revisa en la documentación de Expo cómo abre Expo Go en iOS las actualizaciones publicadas.
- Expo Go no carga módulos nativos propios. Por eso ONNX Runtime corre como **WebAssembly en un WebView oculto**
  (`onnxruntime-web`, un hilo) y no como librería nativa. Lee igual que el Zebra; solo es algo más lento que una app nativa.
- La cola, las preferencias y la configuración quedan dentro de Expo Go: **si se borra Expo Go, se pierden los registros
  aún no enviados**.
- No hay gatillo DataWedge: los códigos de barras y QR se leen con la cámara.

## App propia en el iPhone, sin Expo Go ni PC (sideload gratis desde Linux)

La app se compila como app nativa en una máquina macOS gratuita de GitHub Actions y se firma desde Linux con un
Apple ID gratuito. Así funciona sola en el iPhone, sin Expo Go y sin que el PC esté prendido.

1. **Compilar el `.ipa`:** en GitHub, pestaña *Actions › iOS .ipa sin firmar › Run workflow* (o sube un tag `v*`).
   Cuando termine, descarga el artefacto `RegistroTapas-ipa`; trae `RegistroTapas-sin-firmar.ipa`.
2. **En el iPhone:** activa *Ajustes › Privacidad y seguridad › Modo de desarrollador* (el iPhone se reinicia).
3. **En Pop!_OS:** descarga `iloader-linux-amd64.AppImage` de [iloader](https://github.com/nab138/iloader/releases)
   (código abierto). Sideloader está abandonado y la versión publicada de Impactor (v2.7.3) recibe un error 503 al
   iniciar sesión con Apple. Dale permiso de ejecución (`chmod +x`), conecta el iPhone por cable, desbloquéalo,
   acepta *Confiar en este computador* y abre iloader. Inicia sesión con tu Apple ID (de preferencia uno secundario)
   y usa *Import IPA* con el `.ipa`. Registros: `~/.local/share/me.nabdev.iloader/logs/`.
4. **En el iPhone:** *Ajustes › General › VPN y gestión de dispositivos* › confía en tu Apple ID.

Con un Apple ID gratuito, **la app deja de abrir a los 7 días**: hay que firmarla e instalarla de nuevo (paso 3).
Reinstalar sobre la misma app conserva sus datos (cola, configuración), así que conviene hacerlo antes de que caduque.
Además, Apple permite como máximo 3 apps firmadas así. Ninguna fuente confirma todavía que estas herramientas
funcionen con iOS 27: si iloader falla, prueba Impactor cuando publique una versión nueva.

## Comandos

```bash
npm test                 # pruebas en el PC: lectores con fotos reales (onnxruntime-node), votación, listas, formulario, cola
npm run typecheck        # TypeScript de la app (y `npx tsc --noEmit -p test` para las pruebas)
npx expo lint
npm run build:reader     # rearma la página del lector (también corre solo después de npm install)
```

Para probar el lector del WebView en un navegador del PC, sirve la carpeta del proyecto (por ejemplo
`python3 -m http.server 8790 --bind 127.0.0.1`) y abre `http://localhost:8790/test/harness/index.html`. Esa página
hace lo mismo que la app: manda el WebAssembly, los modelos y una foto en trozos base64 a la página del lector. Incluye las fotos de preforma.

Las fotos de etiquetas de preforma (`test/preform_labels/`) muestran datos reales y no se suben al repositorio. Sin ellas,
sus 5 pruebas se omiten; en otro PC se copian desde el proyecto Android (`app/src/test/resources/preform_labels/` y
`app/src/sharedTest/assets/preform_labels/`).

## Arquitectura

Código en `src/`, con las mismas capas que la app Android:

- `domain/`: campos (`fields.ts`), formatos y fechas (`fieldFormat.ts`), validación de formularios
  (`formValidation.ts`), opciones de la hoja Listas (`optionLists.ts`) y reglas del formulario de Preforma: foto, código,
  otro pallet y "Revisar" (`preformEntry.ts`).
- `reader/`: TypeScript puro, que se prueba en el PC. Es un port directo de `reader/*.kt`: `labelReader.ts`
  (detección, ajuste de perspectiva con Levenberg–Marquardt en `perspectiveFitter.ts`, enderezado a 1000×960,
  PaddleOCR por lotes, lecturas con márgenes 0 y 0,006 y desempate con 0,003 en `textProcessing.ts`).
  - `textRecognizer.ts` es PaddleOCR; los dos lectores comparten la misma sesión para no gastar memoria de más.
  - **Preforma:** `preformCornerDetector.ts` (YOLO11n-pose, 4 esquinas) y `preformLabelEngine.ts` (enderezado a 1000×1960 y
    lectura de cada campo a 3 alturas; si no coinciden, 6 más). `preformTextProcessing.ts` limpia el texto y vota: un valor es
    confiable si coinciden al menos 2 lecturas, una con confianza > 0,5, y ningún otro valor empata.
    `preformLabelReader.ts` es lo que usa la pantalla.
  - `onDemandModel.ts` carga el modelo de preforma cuando se necesita y otra vez si iOS reinicia el WebView. Si iOS lo cierra
    dos veces durante la carga, se detiene y muestra "Reintentar".
  - `webview/entry.ts` corre dentro del WebView con `onnxruntime-web`. `scripts/build-reader.mjs` lo empaqueta con
    esbuild en `readerHtml.generated.ts` y copia `ort-wasm-simd-threaded.wasm` a `assets/reader/`.
  - `readerBridge.tsx` es el lado React Native. Al abrir, manda al WebView el WebAssembly y los modelos de tapas (en trozos de
    512 KB base64); después manda una foto por lectura. Si iOS mata el proceso del WebView, lo recarga.
- `data/`:
  - `appsScriptClient.ts` (GET `estado/listas/listar/duplicado`, POST `guardar`, todo con `clave`).
  - `records.ts` (modelos y JSON; las claves son las columnas de la planilla).
  - `sheetUrlPolicy.ts` (solo `https://script.google.com/macros/…/exec`).
  - `submissionQueue.ts` (cola con reintentos y espera creciente hasta 2 min; lo guardado como `preformula` se envía a `preforma`).
  - `deviceStorage.ts` (AsyncStorage, Llavero y `cola.json` con expo-file-system).
  - `services.ts` arma las piezas.
- `app/`: rutas de **Expo Router** (cada archivo es una pantalla). `_layout.tsx` carga la configuración, monta el lector
  oculto, el estado global y la cámara; `(tabs)/_layout.tsx` define las pestañas (Inicio, Envasado, Preforma,
  Registros). Las pestañas conservan su formulario al cambiar de sección, y el botón atrás de
  Android vuelve a Inicio. Cada ruta exporta un `ErrorBoundary` (`ui/ErrorScreen.tsx`).
- `ui/`: pantallas, controles y estado. `AppContext.tsx` separa el estado en tres contextos (operario, planilla y
  acciones de la interfaz), y `statusMessage.ts` guarda la línea de estado fuera de React para no redibujar todo.
  `ScreenLayout.tsx` es el marco común de las pantallas; Registros usa `FlatList` con carga de páginas al llegar al final.
  `PreformScreen.tsx` tiene los botones y la lectura de Preforma, y `PreformForm.tsx` su formulario. Los estilos dependen del
  tema con `useThemedStyles` (`theme.ts`) y los íconos son de `@expo/vector-icons`. La cámara (`CameraModal.tsx`,
  expo-camera) y la galería (`components/photos.tsx`, expo-image-picker) entregan la foto reducida a 2400 px.

Lo que es contrato con la planilla o con los datos guardados está en español y no se cambia: claves JSON de la API, hojas
`tapado`/`preforma`, `cola.json` con `hoja`/`registro` y las clases del modelo (`etiqueta`, `op`, `lote`…). Los modelos
están en `assets/models/` y son copia de los del proyecto Android. Si cambian allá, hay que copiarlos aquí.

## Falta probar en el iPhone

- **Cámara:** que la guía vertical encuadre bien la etiqueta y que se lea con la luz y la distancia reales.
- **Tiempo:** cuánto tarda la primera carga del modelo de preforma y cada lectura (el tiempo aparece al terminar).
- **Memoria:** leer varias etiquetas seguidas de tapas y de preforma, y volver a la app después de usar otras, sin que iOS
  cierre el lector.
