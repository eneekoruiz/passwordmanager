# Contras 2

La cartera: cada cuenta es una tarjeta con su propio grabado, y cada cosa local (una nota, el Wi-Fi, un DNI, un ticket, una clave de API) tiene su forma. Al tocar una sube, y con «Ver datos» se da la vuelta.

Es otra interfaz para **la misma bóveda** que Contras. El cifrado, la sincronización y el desbloqueo se importan de `../src`; aquí solo vive lo nuevo. Un fallo en esta carpeta no afecta al build de la v1.

| Carpeta | Qué hay |
| --- | --- |
| `core/` | Lo que no toca la pantalla: orden, búsqueda, revisión de contraseñas, historial de versiones, importar, el dibujo del grabado |
| `objects/` | Cómo se ve cada tarjeta por delante y por detrás |
| `wallet/`, `forms/`, `settings/`, `lock/` | Las pantallas |
| `scan/` | Encontrar tarjetas en una foto, recortarlas y enderezarlas |
| `files/` | Fotos y archivos cifrados |
| `share/` | Enlaces para compartir (mismo formato que la v1) |

```bash
npm run demo:2    # cuentas inventadas, sin Firebase: http://localhost:5174
npm run dev:2     # con tu bóveda (usa el .env de la raíz)
npm run test:2
npm run build:2   # deja la web en contras2/dist y la demo en contras2/dist/demo
```

La demo se publica con la app, en `/demo/`: es la que abre el portfolio. No usa Firebase, no guarda nada y se reinicia al recargar.

## Desplegar en Vercel, aparte de la v1

1. **Add New → Project** y elige otra vez el repo `passwordmanager`. Un repo puede tener varios proyectos.
2. Deja **Root Directory** en la raíz (la v2 necesita `src/`). Pon:
   - Build Command: `npm run build:2`
   - Output Directory: `contras2/dist`
3. Añade las cuatro variables `VITE_FIREBASE_*` (producción y preview). En el proyecto de la v1 están marcadas como sensibles y Vercel no las enseña: están en **Firebase → Configuración del proyecto → Tus apps → Configuración del SDK**. Vite las mete al compilar, así que después hay que volver a desplegar.
4. En **Firebase → Authentication → Settings → Authorized domains**, añade el dominio nuevo.
5. Para entrar con Google hace falta un paso más: en **Google Cloud → APIs y servicios → Credenciales**, abre el cliente web de OAuth y añade `https://TU-DOMINIO/__/auth/handler` a las URI de redirección. Con correo y contraseña no hace falta.

`vercel.json` (cabeceras de seguridad y rutas) vale para los dos proyectos.

La primera vez, entra con tu cuenta de siempre y tu Contraseña Maestra: baja la bóveda de la nube. La cara o la huella hay que activarlas de nuevo, porque van ligadas al dominio.

## El logotipo de cada tarjeta

La tarjeta se forma con el logotipo de su marca: se graba en grande a la derecha y las líneas son las ondas que salen de él (`engraving.ts`). Los colores se ajustan lo justo para que el texto cumpla el contraste AA; hay una prueba que lo mira en todas las marcas.

- Los de las marcas conocidas van dentro de la app: `virtual:brand-marks`, en `vite.config.js`, los saca de `simple-icons` y de `logos` al compilar.
- Si la app no lo trae, se pide el icono de la web por `/logo/<dominio>`, que `vercel.json` lleva a Google: así Google no sabe quién lo pide. `icon.ts` separa el dibujo del fondo y elige el color de la tarjeta. No se guarda, porque diría fuera de la bóveda qué webs usas.
- Sin icono, la tarjeta lleva la inicial y el grabado de siempre.

## Escanear

Todo pasa en el dispositivo, sin librerías ni servicios. `detect.ts` separa la foto en fondo y no fondo de varias maneras y `lines.ts` busca además los lados rectos, para las tarjetas del color de la mesa. De cada una se quedan las cuatro esquinas; `warp.ts` la endereza y la recorta.

La foto se vuelve a codificar (así pierde el sitio y la fecha que apunta la cámara), se cifra con una llave propia de ese archivo y la llave se guarda dentro de la bóveda. En la nube solo queda un archivo sin nombre ni tipo.

## Historial

Un documento guarda sus versiones anteriores con su foto y sus fechas (`core/versions.ts`). Renovar manda la actual al historial; nunca se borra sola. Las versiones van en la bóveda, así que se cifran y se sincronizan con lo demás.

## Diferencias a propósito con la v1

- El Autopilot está apagado: no da contraseñas por buenas sin probarlas ni añade cuentas al entrar. Aquí se apunta cuando alguien confirma que ha podido entrar (`checkedAt`).
- Al compartir solo viaja el usuario y la contraseña; los códigos del segundo paso y las notas, si se marcan.
