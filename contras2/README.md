# Contras 2

La cartera: cada cuenta es una tarjeta. Al tocarla sube, y con «Ver datos» se da la vuelta y enseña la contraseña, el código 2FA y el correo.

Es otra interfaz para **la misma bóveda** que Contras. El cifrado, la sincronización, el desbloqueo, el formulario y los ajustes se importan de `../src`; aquí solo vive lo nuevo. Un fallo en esta carpeta no afecta al build de la v1.

```bash
npm run demo:2    # cuentas inventadas, sin Firebase: http://localhost:5174
npm run dev:2     # con tu bóveda (usa el .env de la raíz)
npm run test:2
npm run build:2   # deja la web en contras2/dist
```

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

## Qué no está aquí

Notas, Wi-Fi, documentos, el buzón y compartir siguen en la v1. Al sincronizar no se pierden.
