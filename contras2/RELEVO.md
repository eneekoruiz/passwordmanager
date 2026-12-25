# Relevo de Contras 2

Para quien siga con esto, sea persona o IA. Estado a 25 de diciembre de 2026.

## Para empezar con otra IA

Copia esto:

> Sigue con Contras 2, en el repo eneekoruiz/passwordmanager, rama `claude/contras-2-rediseno`. Lee antes `contras2/RELEVO.md` y `contras2/README.md`. Arranca la demo con `npm install && npm run demo:2` y míralo en tamaño de móvil antes de cambiar nada. No rompas la v1, no fusiones en `main` sin que yo lo diga y no me pidas claves por el chat. Empieza por el login de la v1, sigue por «Sin comprobar» y luego por «Ideas». Sube cada cosa a la rama en cuanto funcione y pase los tests.

## Dónde está

- El rediseño está en `main` y desplegado desde el 25 de diciembre de 2026. Se sigue trabajando en la rama `claude/contras-2-rediseno`.
- Fusionar en `main` despliega solo los tres proyectos de Vercel (las dos webs de la v1 y Contras 2). **No se fusiona sin que Eneko lo diga.**
- Qué es cada carpeta, cómo funciona el escáner y en qué se aparta de la v1: `contras2/README.md`.

```bash
npm install
npm run demo:2     # cuentas inventadas, sin Firebase: http://localhost:5174
npm run test:2 && npx vitest run src && npm run build:2 && npm run build
```

En la demo: `?cerrada` empieza en la cerradura, `?conflicto` simula cambios de otro aparato al sincronizar, y `#/link/muestra?key=x` o `#/link/unavez?key=x` enseñan lo que ve quien recibe un enlace.

## Qué pidió Eneko

1. Cada cuenta como una tarjeta de la cartera de Apple, sin romper la v1, que le gusta.
2. Que impacte, con detalle, y con los mismos recursos que la v1: que se vea dónde están las cosas locales y cómo crear una identidad.
3. Escanear sus tarjetas de verdad (una o todas en una foto), quitarles el fondo y poder enseñar la imagen sobre blanco o negro. También Wi-Fi y claves de API.
4. Historial: al renovar el DNI, el anterior pasa atrás con su foto y sus fechas, y se ven todos.

Las cuatro cosas están hechas. La primera Contras 2 no le gustó: «parece hecha por una IA, vieja, fea».

## Comprobado

- Tests de la v1 y de Contras 2, tipos, los dos builds y `npm run audit:system`.
- Con la bóveda de verdad (cifrado real, sin Firebase): escanear, renovar, recargar, cambiar la contraseña maestra y volver a abrir las fotos. En el disco no queda nada legible, y la contraseña antigua deja de abrir.
- La versión compilada con las cabeceras de `vercel.json`: la CSP no bloquea nada.
- Contraste, tamaño de los botones, nombres para lector de pantalla y uso con teclado, en claro y en oscuro.

## Sin comprobar

- [ ] **Nada con Firebase de verdad**: entrar, sincronizar, subir y bajar fotos (`files/store.ts`, `useFileUploads`) y crear o abrir enlaces (`share/links.ts`). Aquí no había claves.
- [ ] **Un móvil de verdad**: hacer la foto con la cámara, fotos HEIC del iPhone, compartir la imagen, que la pantalla no se apague al enseñar, el brillo al mover el móvil y la barra de arriba con la app instalada.
- [ ] **La copia de seguridad completa, a mano** (`files/backup.ts`). Es lo último que se hizo: tiene tests con cifrado de verdad, pero falta descargar una desde los ajustes, recuperarla en otro navegador y mirar que están las fotos y lo de «solo en este dispositivo».
- [ ] Fotos reales de tarjetas. El escáner se ha afinado con fotos dibujadas: acierta casi todas; falla con una tarjeta del mismo color que la mesa, y ahí se ajustan las esquinas a mano.

## Pendiente de Eneko

- [ ] En Vercel, en el proyecto de Contras 2, faltaban `VITE_FIREBASE_API_KEY` y `VITE_FIREBASE_APP_ID`. Las pega él (que no las mande por chat) y hay que volver a desplegar.

## Lo que el rediseño cambió en la v1

- Al abrir la bóveda se perdían las etiquetas, los archivos, la marca «solo en este dispositivo» y las fechas de uso (`src/utils/identity.ts`). Lo ya perdido no vuelve.
- Los archivos adjuntos se cifraban con la contraseña maestra y dejaban de abrirse al cambiarla. Ahora cada uno lleva su llave. El cambio de contraseña de la v1 todavía no rescata los antiguos; el de Contras 2 sí (`files/rekey.ts`).
- Al compartir una cuenta ya no van dentro sus archivos.
- `VaultProvider` acepta `hasAutopilot`. La v1 lo deja encendido.

## Fallos de la v1 que siguen ahí

Encontrados al reutilizar su código. Preguntar antes de tocarlos.

- La copia cifrada de la v1 deja fuera, sin avisar, lo que es «solo en este dispositivo», y al recuperar una copia lo borra. En Contras 2 ya va dentro, con las fotos, y al recuperar se queda lo que solo estaba aquí.
- El Autopilot da por verificadas las contraseñas sin probarlas, cambia la fecha de todas en cada entrada (y eso provoca conflictos entre aparatos) y añade unas 24 cuentas vacías la primera vez en cada navegador.
- «Compartir con usuario de Contras» no puede funcionar: nadie publica su llave pública. Por eso en Contras 2 solo está el enlace.
- «Ocultar la contraseña» en un enlace solo la tapa: quien lo recibe la tiene igual.
- El generador de frases usa 24 palabras: muy fácil de adivinar.
- `normalizeAccount` pierde el segundo paso por correo.

## Lo siguiente, pedido por Eneko: rediseñar el login de la v1

Es el de la Contras normal, no el de Contras 2. Sus palabras: «es muy muy feo la verdad». Va antes que las ideas de abajo.

Está en `src/components/UnlockScreen.tsx` (más de mil líneas: entrar, crear cuenta, recuperar el acceso, contraseña maestra, huella y llave física) y en `src/components/VaultLoaderScreen.tsx` («Abriendo tu bóveda»).

Lo que se ve mal en el móvil:

- «Entrar con correo», apagado, es texto blanco sobre blanco: parece que falta el botón.
- El hueco de la contraseña usa otra letra y el texto sale cortado («Escribe tu contraseña de acces»).
- La nota amarilla con la bombilla pesa más que el formulario, y habla de la contraseña maestra cuando todavía no se ha pedido.
- «Google (Método secundario)» es jerga. Basta con «Entrar con Google».
- Cada etiqueta va a su manera: una en mayúsculas y la otra no.
- La tarjeta flota sobre un degradado menta sin relación con nada, y antes de entrar sale «Abriendo tu bóveda» con un porcentaje, aunque no se esté abriendo ninguna.

Qué respetar:

- **Solo cambia cómo se ve.** La v1 le gusta y la usa a diario: no tocar cómo se entra, se cifra ni se recupera el acceso. Mejor sacar las pantallas a archivos pequeños y dejar la lógica donde está.
- Que se note que es de la misma familia que Contras 2 sin ser una copia. `contras2/src/lock/LockScreen.tsx` ya resuelve los mismos casos y sirve de guía.
- Revisar todos los estados, en claro y en oscuro, a 320 y 390 px de ancho: entrar, crear cuenta, recuperar, escribir la maestra, contraseña mal puesta, sin conexión y cargando.
- `tests/e2e/onboarding.spec.ts` busca los textos de ahora («Hola de nuevo», «Google (Método secundario)»…). Al cambiarlos, hay que cambiarlos también ahí.
- Enseñárselo a Eneko antes de fusionar: `main` despliega la v1.

## Ideas, por orden de lo que aportan

1. **Leer la tarjeta al escanear**: sacar el nombre, el número y la caducidad de la foto (Tesseract.js servido desde la propia app, nunca en un servidor). Hoy se escriben a mano.
2. **Avisos de caducidad** fuera de la app. Lo más sencillo, sin servidor: un botón que descargue un `.ics` con la fecha y un aviso, y lo guarda el calendario del móvil.
3. **La cámara dentro de la app**, con el marco siguiendo la tarjeta. Hay que abrir `camera=(self)` en `vercel.json`.
4. **Códigos de barras y QR**: reconocerlos al escanear (`@zxing/library`, que es solo JS y no obliga a tocar la CSP) y volver a dibujarlos nítidos al enseñar la tarjeta de la biblioteca o del súper. `uqr` ya está para los QR.
5. Un modo «Enseñar» con varias tarjetas elegidas, para pasar de una a otra sin entrar en la cartera.
6. Pasar los tests de pantalla que se hicieron a mano (renovar, historial, escanear, compartir) a Playwright, en `tests/`.

## Cosas que muerden

- Cada pantalla que se descarga aparte necesita su propio `<Suspense key>` dentro de `AnimatePresence`. Con uno común, la hoja que se está cerrando se queda a medias.
- Las tarjetas miden todo en `cqw`: la misma pieza vale a tamaño completo, en la pila y en miniatura.
- Nada de secretos en la cara de delante ni en el DOM mientras no se ven.
- Los logotipos salen de `simple-icons` al compilar; no se dibujan a mano. Los documentos no imitan emblemas oficiales.
- El color lo ponen las tarjetas; la interfaz es solo tinta y fondo. Textos cortos, de tú y en castellano normal.
