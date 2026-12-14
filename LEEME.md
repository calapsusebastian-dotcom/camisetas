# Entrega de camisetas · Asociados

Aplicación web (HTML + CSS + JavaScript) con Firebase para registrar la entrega de camisetas: foto del asociado, nombre, cédula, talla y firma del caficultor.

## Archivos

```
index.html              Las 3 pantallas (registro, éxito, historial)
css/styles.css          Diseño
js/app.js               Lógica: cámara, firma, guardado, historial
js/firebase-config.js   ← AQUÍ van los datos de tu proyecto Firebase
js/asociados.js         Listado cédula → nombre (datos personales: está en .gitignore, no se sube a GitHub)
herramientas/           Script que sube ese listado a Firebase
firestore.rules         Reglas de seguridad de la base de datos
```

## Configurar Firebase (una sola vez, ~10 minutos)

1. Entra a https://console.firebase.google.com y crea un proyecto.
2. **Firestore Database** → Crear base de datos → modo producción → región `southamerica-east1` (São Paulo) o `us-east1`.
3. **Authentication** → Comenzar → pestaña *Sign-in method* → habilita **Anónimo**.
   (La app inicia sesión sola y sin contraseña; solo sirve para que extraños no puedan leer la base desde fuera de la app.)
4. **Configuración del proyecto** (engranaje) → *Tus apps* → ícono `</>` (Web) → registra la app → copia el objeto `firebaseConfig` y pégalo en `js/firebase-config.js`.
5. Firestore → pestaña **Reglas** → pega el contenido de `firestore.rules` → Publicar.
6. (Opcional) En `js/firebase-config.js` pon `META_TOTAL` con el número total de camisetas.

## Subir el listado de asociados

1. Firestore → **Reglas**: pega `firestore.rules`, pero cambia temporalmente todo el bloque `asociados` por:
   ```
   match /asociados/{cedula} {
     allow get: if request.auth != null;
     allow list: if false;
     allow write: if request.auth != null;
   }
   ```
   y publica.
2. En la carpeta del proyecto ejecuta `node herramientas/subir-asociados.mjs`.
3. **Vuelve a publicar `firestore.rules` tal como está en este proyecto**, para que nadie pueda modificar el listado.

Desde la app se pueden **agregar** personas que no estén (botón *Agregar al listado*); corregir o borrar se hace en la consola.

Sin señal, la app solo completa el nombre de las cédulas que ese teléfono ya haya consultado.

## Publicarla (para usarla desde el celular)

La cámara del navegador **solo funciona con HTTPS**, así que hay que publicarla. Lo más fácil es Firebase Hosting (gratis):

```bash
npm install -g firebase-tools
firebase login
firebase use exporta-80fa4   # firebase.json ya viene configurado (no publica el listado)
firebase deploy
```

Te da un enlace como `https://tu-proyecto.web.app`. Ábrelo en el celular; en Chrome usa *Menú → Agregar a pantalla principal* para que quede como una app.

Para probar en el computador puedes usar `npx serve .` y abrir `http://localhost:3000` (localhost sí permite la cámara).

## Cómo guarda los datos

| Colección | Contenido | Para qué |
|---|---|---|
| `entregas` | nombre, cédula, talla, entregadoPor, fecha, miniatura (≈5 KB) | El historial carga rápido |
| `evidencias` | foto (≈80 KB) y firma (PNG), con el mismo ID | Se abre al tocar una entrega |

- Las fotos se comprimen y se guardan dentro de Firestore, así que **no necesitas Firebase Storage** (que hoy exige el plan de pago). El plan gratis aguanta miles de entregas.
- **Sin señal:** la entrega queda guardada en el teléfono y se sube sola cuando vuelve la conexión (en el historial aparece "⏳ por subir"). El teléfono sí necesita internet la primera vez que se abre la app.
- **Cédula repetida:** la app avisa y no deja registrar dos entregas a la misma cédula. Para permitirlo, cambia `PERMITIR_DUPLICADOS` a `true` al inicio de `js/app.js`.
- Desde la app nadie puede editar ni borrar registros; eso solo se hace desde la consola de Firebase.
- El botón de descarga del historial genera un **Excel (.xlsx) con la foto y la firma** de cada entrega, según el filtro y la búsqueda que tengas puestos.
