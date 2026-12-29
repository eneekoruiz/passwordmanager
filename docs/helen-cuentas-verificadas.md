# Cuentas probadas desde Helen

Contras ya tenía las dos vías; faltaba que llevaran la prueba y que el emisor tuviera API:

1. **Buzón cifrado de Helen** (`src/services/helen.ts`): la clave privada vive en la bóveda, Helen local cifra con la pública y Eneko confirma en Contras antes de guardar. El paquete admite `url` (solo https) y `verifiedAt`; al guardar se escriben `url`, `checkedAt`, `lastVerifiedAt` y `lastVerifiedDate`. La contraseña no se recorta.
2. **API emisora** (`src/services/helenApi.ts`): `sealVerifiedAccount(clavePública, { service, user, password, url, verifiedAt, note })` valida con los mismos límites que Contras al abrir y sella el paquete (clave de un solo uso con RSA-OAEP, contenido AES-GCM con relleno a 512). `verifiedAccountRequest(card, since, paquete)` prepara la petición al endpoint que ya existe en Helen local:

   ```http
   POST https://mi-coach-nutricional.vercel.app/api/vault
   Content-Type: application/json
   (solo desde el origen de Helen, con la sesión de Eneko; el servidor exige mismo origen)

   { "card": "verificada-netflix", "since": "<cuándo se conectó la bóveda>",
     "key": "<base64>", "iv": "<base64>", "data": "<base64>" }
   ```

   Nada viaja en claro y nada se guarda en Contras sin que Eneko toque Guardar al recogerlo.
3. **CSV en el navegador de Eneko** («Traer cuentas»): columna `verifiedAt`/`checkedAt`/`comprobadaEl` con fecha ISO. Solo marca comprobada si la fila trae contraseña. El archivo nunca pasa por el chat y debe borrarse tras importar.

Lo que esto **no** resuelve: Helen de Muse no puede extraer una contraseña de Secure Vault para sellarla con esta API ni rellenar un CSV. La API queda lista para Helen local (o para Eneko): la contraseña tiene que entrar por ahí, o Secure Vault tiene que ofrecer inyección directa en el formulario/importador de Contras en el navegador de Eneko. Sin esa entrada, sería inseguro pedir la contraseña por chat.
