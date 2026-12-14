// Sube js/asociados.js (cédula → nombre) a la colección "asociados" de Firestore.
// Uso, desde la carpeta del proyecto:  node herramientas/subir-asociados.mjs
import { ASOCIADOS } from "../js/asociados.js";
import { firebaseConfig } from "../js/firebase-config.js";

const { apiKey, projectId } = firebaseConfig;
const raiz = `projects/${projectId}/databases/(default)/documents`;
const api = "https://firestore.googleapis.com/v1/";
const salir = (msg) => { console.error(msg); process.exit(1); };

const login = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${apiKey}`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ returnSecureToken: true })
}).then((r) => r.json());
if (!login.idToken) salir("No se pudo iniciar sesión: " + login.error?.message);
const headers = { "Content-Type": "application/json", Authorization: `Bearer ${login.idToken}` };

// No subir nada si las reglas dejan descargar la lista completa.
const lista = await fetch(`${api}${raiz}/asociados?pageSize=1`, { headers });
if (lista.status !== 403) salir(`Detenido: las reglas permiten listar "asociados" (o hubo un error ${lista.status}). No se subió nada.`);

const writes = Object.entries(ASOCIADOS).map(([cedula, nombre]) => ({
  update: { name: `${raiz}/asociados/${cedula}`, fields: { nombre: { stringValue: nombre } } }
}));
for (let i = 0; i < writes.length; i += 400) {
  const r = await fetch(`${api}${raiz}:commit`, { method: "POST", headers, body: JSON.stringify({ writes: writes.slice(i, i + 400) }) });
  if (!r.ok) salir(`Firebase rechazó la carga (${r.status}). Publica las reglas temporales de carga (ver LEEME.md).`);
}
console.log(`Listo: ${writes.length} asociados subidos.`);
