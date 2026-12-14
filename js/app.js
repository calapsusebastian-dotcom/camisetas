// ===============================================================
//  Entrega de camisetas · lógica de la aplicación
//  HTML + CSS + JavaScript (módulos) + Firebase (Firestore + Auth)
// ===============================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  collection, doc, setDoc, getDoc, getDocs, query, where, orderBy, limit,
  onSnapshot, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { firebaseConfig, META_TOTAL, COLECCION } from "./firebase-config.js";

// Si es false, no deja registrar dos entregas con la misma cédula.
const PERMITIR_DUPLICADOS = false;

// ---------- Firebase ----------
const app = initializeApp(firebaseConfig);
// Caché local: si se va la señal en la finca, se guarda en el teléfono y se sube al volver.
const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() })
});
const auth = getAuth(app);
const colEntregas = collection(db, COLECCION);
const colEvidencias = collection(db, "evidencias"); // foto y firma completas (aparte, para que el historial cargue rápido)

let usuario = null;
const authLista = new Promise((resolve) => {
  onAuthStateChanged(auth, (u) => {
    if (u) { usuario = u; resolve(u); iniciarHistorial(); }
  });
});
signInAnonymously(auth).catch((e) => {
  console.error(e);
  toast("No se pudo conectar con Firebase. Revisa la configuración e internet.", true);
});

// ---------- Utilidades ----------
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtFecha = (ms) => new Date(ms).toLocaleDateString("es-CO", { day: "numeric", month: "short" });
const fmtHora = (ms) => {
  const d = new Date(ms), h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};
const fmtCedula = (c) => String(c).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

let toastTimer;
function toast(msg, error = false) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.toggle("error", error);
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 3800);
}

// ---------- Navegación ----------
function irA(nombre) {
  $$(".screen").forEach((s) => s.classList.remove("active"));
  $(`#screen-${nombre}`).classList.add("active");
  if (nombre !== "registro") detenerCamara();
  if (nombre === "registro") requestAnimationFrame(ajustarFirma);
  window.scrollTo(0, 0);
}
$$("[data-go]").forEach((b) => b.addEventListener("click", () => irA(b.dataset.go)));

// ---------- Estado del formulario ----------
const estado = { foto: null, miniatura: null, talla: "M", duplicado: null };

const inNombre = $("#nombre");
const inCedula = $("#cedula");
const inEntregador = $("#entregador");
const chkConfirmo = $("#confirmo");
const btnRegistrar = $("#btn-registrar");

inEntregador.value = localStorage.getItem("entregador") || "";
inEntregador.addEventListener("input", () => { localStorage.setItem("entregador", inEntregador.value.trim()); validar(); });
inNombre.addEventListener("input", () => { mostrarAgregar(); validar(); });
inCedula.addEventListener("input", () => {
  inCedula.value = inCedula.value.replace(/\D/g, "");
  estado.duplicado = null;
  $("#cedula-aviso").hidden = true;
  buscarAsociado();
  validar();
});
inCedula.addEventListener("blur", revisarDuplicado);
chkConfirmo.addEventListener("change", validar);

$$(".talla").forEach((b) => b.addEventListener("click", () => {
  $$(".talla").forEach((x) => { x.classList.remove("on"); x.setAttribute("aria-checked", "false"); });
  b.classList.add("on"); b.setAttribute("aria-checked", "true");
  estado.talla = b.textContent.trim();
}));

// Al escribir la cédula, trae el nombre desde la colección "asociados".
let nombreDelListado = "";
let esperaBusqueda;
let cedulaNueva = ""; // cédula consultada que no está en el listado
const btnAgregar = $("#btn-agregar");
function mostrarAgregar() {
  btnAgregar.hidden = !(cedulaNueva && cedulaNueva === inCedula.value && inNombre.value.trim().length > 2);
}
function avisoListado(texto, encontrado = false) {
  const info = $("#cedula-info");
  info.textContent = texto;
  info.classList.toggle("no", !encontrado);
  info.hidden = !texto;
}

function buscarAsociado() {
  clearTimeout(esperaBusqueda);
  // Si la cédula cambió, no dejar el nombre de la persona anterior.
  if (nombreDelListado && inNombre.value === nombreDelListado) inNombre.value = "";
  nombreDelListado = "";
  cedulaNueva = "";
  avisoListado("");
  mostrarAgregar();

  const c = inCedula.value;
  if (c.length < 7) return;
  esperaBusqueda = setTimeout(async () => {
    try {
      await authLista;
      const snap = await getDoc(doc(db, "asociados", c));
      if (inCedula.value !== c) return;
      if (snap.exists()) {
        inNombre.value = nombreDelListado = snap.data().nombre;
        avisoListado("✓ Está en el listado.", true);
      } else {
        cedulaNueva = c;
        avisoListado("No aparece en el listado. Verifica el número.");
        mostrarAgregar();
      }
    } catch (e) {
      console.warn("No se pudo consultar el listado", e);
      if (inCedula.value === c) avisoListado("No se pudo consultar el listado. Escribe el nombre.");
    }
    validar();
  }, 400);
}

btnAgregar.addEventListener("click", async () => {
  const c = cedulaNueva;
  const nombre = inNombre.value.trim().replace(/\s+/g, " ").toUpperCase();
  if (!c || c !== inCedula.value) return;
  // Desde la app no se puede corregir ni borrar: confirmar antes.
  if (!confirm(`¿Agregar al listado?\n\n${nombre}\nC.C. ${fmtCedula(c)}`)) return;
  btnAgregar.disabled = true;
  try {
    await authLista;
    // Sin señal la escritura queda en el teléfono; a los 5 s seguimos.
    await Promise.race([setDoc(doc(db, "asociados", c), { nombre }), new Promise((r) => setTimeout(r, 5000))]);
    if (inCedula.value === c) {
      cedulaNueva = "";
      inNombre.value = nombreDelListado = nombre;
      avisoListado("✓ Agregado al listado.", true);
      mostrarAgregar();
    }
    toast("Persona agregada al listado.");
  } catch (e) {
    console.error(e);
    toast("No se pudo agregar: " + (e.code || e.message), true);
  } finally {
    btnAgregar.disabled = false;
    validar();
  }
});

async function revisarDuplicado() {
  const c = inCedula.value.trim();
  if (c.length < 5 || PERMITIR_DUPLICADOS) return;
  try {
    await authLista;
    const snap = await getDocs(query(colEntregas, where("cedula", "==", c), limit(1)));
    if (!snap.empty && inCedula.value.trim() === c) {
      const d = snap.docs[0].data();
      estado.duplicado = d;
      const av = $("#cedula-aviso");
      av.textContent = `Esta cédula ya recibió camiseta el ${fmtFecha(d.fechaMs)} a las ${fmtHora(d.fechaMs)} (${d.nombre}).`;
      av.hidden = false;
      validar();
    }
  } catch (e) { console.warn("No se pudo verificar duplicado", e); }
}

function validar() {
  const datos = inNombre.value.trim().length > 2 && inCedula.value.trim().length >= 5;
  const firma = firmaTieneTrazo && chkConfirmo.checked;
  const pasos = { foto: !!estado.foto, datos, firma };
  for (const k in pasos) $(`#step-${k}`).classList.toggle("done", pasos[k]);

  const faltan = [];
  if (!inEntregador.value.trim()) faltan.push("tu nombre (quien entrega)");
  if (!pasos.foto) faltan.push("la foto");
  if (!pasos.datos) faltan.push("los datos");
  if (!firmaTieneTrazo) faltan.push("la firma");
  else if (!chkConfirmo.checked) faltan.push("marcar la confirmación");

  let ok = faltan.length === 0;
  let texto = ok ? "Todo listo. Se guardará con fecha y hora." : "Falta " + faltan.join(", ") + ".";
  if (estado.duplicado && !PERMITIR_DUPLICADOS) { ok = false; texto = "Esta cédula ya tiene una entrega registrada."; }
  btnRegistrar.disabled = !ok;
  $("#hint").textContent = texto;
  return ok;
}

// ---------- Cámara ----------
const video = $("#video");
const visor = $("#foto-vacia");
let stream = null;
let modoCamara = "user"; // "user" = frontal, "environment" = trasera

async function abrirCamara() {
  if (!navigator.mediaDevices?.getUserMedia) {
    $("#input-archivo").click();
    return;
  }
  try {
    detenerCamara();
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: modoCamara, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false
    });
    video.srcObject = stream;
    await video.play();
    visor.classList.add("live");
    visor.classList.toggle("mirror", modoCamara === "user");
    $("#vf-controls").hidden = false;
  } catch (e) {
    console.warn(e);
    toast("No se pudo abrir la cámara. Usa la opción de subir foto.", true);
    $("#input-archivo").click();
  }
}

function detenerCamara() {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
  visor.classList.remove("live");
  $("#vf-controls").hidden = true;
}

// Reduce la imagen para que pese poco (cabe en Firestore sin pagar Storage)
function procesarImagen(fuente, anchoOriginal, altoOriginal, espejo = false) {
  const cv = $("#canvas-captura");
  const ctx = cv.getContext("2d");
  // Foto principal: máx. 800 px
  const escala = Math.min(1, 800 / Math.max(anchoOriginal, altoOriginal));
  cv.width = Math.round(anchoOriginal * escala);
  cv.height = Math.round(altoOriginal * escala);
  ctx.save();
  if (espejo) { ctx.translate(cv.width, 0); ctx.scale(-1, 1); }
  ctx.drawImage(fuente, 0, 0, cv.width, cv.height);
  ctx.restore();
  const foto = cv.toDataURL("image/jpeg", 0.72);

  // Miniatura cuadrada 120 px para el historial
  const lado = Math.min(cv.width, cv.height);
  const mini = document.createElement("canvas");
  mini.width = mini.height = 120;
  mini.getContext("2d").drawImage(cv, (cv.width - lado) / 2, (cv.height - lado) / 2, lado, lado, 0, 0, 120, 120);
  const miniatura = mini.toDataURL("image/jpeg", 0.7);
  return { foto, miniatura };
}

function ponerFoto({ foto, miniatura }) {
  estado.foto = foto;
  estado.miniatura = miniatura;
  $("#foto-preview").src = foto;
  visor.hidden = true;
  $("#foto-lista").hidden = false;
  validar();
}

function quitarFoto() {
  estado.foto = estado.miniatura = null;
  $("#foto-lista").hidden = true;
  visor.hidden = false;
  validar();
}

$("#btn-abrir-camara").addEventListener("click", abrirCamara);
$("#btn-cancelar-cam").addEventListener("click", detenerCamara);
$("#btn-girar").addEventListener("click", () => {
  modoCamara = modoCamara === "user" ? "environment" : "user";
  abrirCamara();
});
$("#btn-disparar").addEventListener("click", () => {
  if (!video.videoWidth) return;
  const r = procesarImagen(video, video.videoWidth, video.videoHeight, modoCamara === "user");
  detenerCamara();
  ponerFoto(r);
});
$("#btn-repetir").addEventListener("click", () => { quitarFoto(); abrirCamara(); });

$("#input-archivo").addEventListener("change", (e) => {
  const archivo = e.target.files?.[0];
  if (!archivo) return;
  const img = new Image();
  img.onload = () => { ponerFoto(procesarImagen(img, img.naturalWidth, img.naturalHeight)); URL.revokeObjectURL(img.src); };
  img.onerror = () => toast("No se pudo leer la imagen.", true);
  img.src = URL.createObjectURL(archivo);
  e.target.value = "";
});

// ---------- Firma ----------
const lienzo = $("#firma");
const pad = $("#sign-pad");
const lctx = lienzo.getContext("2d");
let trazos = [];        // [[{x,y}, ...], ...] en px CSS
let trazoActual = null;
let firmaTieneTrazo = false;

function ajustarFirma() {
  const r = lienzo.getBoundingClientRect();
  if (!r.width) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  lienzo.width = Math.round(r.width * dpr);
  lienzo.height = Math.round(r.height * dpr);
  lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  redibujar();
}

function dibujarTrazo(ctx, puntos) {
  if (!puntos.length) return;
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#0F2E22";
  ctx.beginPath();
  ctx.moveTo(puntos[0].x, puntos[0].y);
  if (puntos.length === 1) ctx.lineTo(puntos[0].x + 0.1, puntos[0].y + 0.1);
  for (let i = 1; i < puntos.length - 1; i++) {
    const mx = (puntos[i].x + puntos[i + 1].x) / 2;
    const my = (puntos[i].y + puntos[i + 1].y) / 2;
    ctx.quadraticCurveTo(puntos[i].x, puntos[i].y, mx, my);
  }
  if (puntos.length > 1) { const u = puntos[puntos.length - 1]; ctx.lineTo(u.x, u.y); }
  ctx.stroke();
}

function redibujar() {
  const r = lienzo.getBoundingClientRect();
  lctx.clearRect(0, 0, r.width, r.height);
  trazos.forEach((t) => dibujarTrazo(lctx, t));
}

function punto(e) {
  const r = lienzo.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

lienzo.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  lienzo.setPointerCapture(e.pointerId);
  trazoActual = [punto(e)];
  trazos.push(trazoActual);
  redibujar();
});
lienzo.addEventListener("pointermove", (e) => {
  if (!trazoActual) return;
  e.preventDefault();
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  evs.forEach((ev) => trazoActual.push(punto(ev)));
  redibujar();
});
const finTrazo = () => {
  if (!trazoActual) return;
  trazoActual = null;
  const total = trazos.reduce((n, t) => n + t.length, 0);
  firmaTieneTrazo = total > 8; // evita que un toque accidental cuente como firma
  pad.classList.toggle("signed", firmaTieneTrazo);
  validar();
};
lienzo.addEventListener("pointerup", finTrazo);
lienzo.addEventListener("pointercancel", finTrazo);

function borrarFirma() {
  trazos = [];
  firmaTieneTrazo = false;
  pad.classList.remove("signed");
  redibujar();
  validar();
}
$("#btn-borrar-firma").addEventListener("click", borrarFirma);
window.addEventListener("resize", ajustarFirma);

function exportarFirma() {
  // PNG con fondo blanco, 600 px de ancho
  const r = lienzo.getBoundingClientRect();
  const escala = 600 / r.width;
  const out = document.createElement("canvas");
  out.width = 600;
  out.height = Math.round(r.height * escala);
  const c = out.getContext("2d");
  c.fillStyle = "#fff";
  c.fillRect(0, 0, out.width, out.height);
  c.scale(escala, escala);
  trazos.forEach((t) => dibujarTrazo(c, t));
  return out.toDataURL("image/png");
}

// ---------- Guardar en Firebase ----------
btnRegistrar.addEventListener("click", async () => {
  if (!validar()) return;
  btnRegistrar.disabled = true;
  btnRegistrar.classList.add("loading");
  $(".btn-label").textContent = "Guardando";

  try {
    await authLista;
    const ahora = Date.now();
    const ref = doc(colEntregas); // genera el ID antes de guardar
    const registro = {
      nombre: inNombre.value.trim(),
      cedula: inCedula.value.trim(),
      talla: estado.talla,
      entregadoPor: inEntregador.value.trim(),
      confirmado: true,
      miniatura: estado.miniatura,
      fechaMs: ahora,
      creadoEn: serverTimestamp(),
      uid: usuario?.uid || null,
      dispositivo: navigator.userAgent.slice(0, 150)
    };
    const evidencia = { foto: estado.foto, firma: exportarFirma(), fechaMs: ahora };

    // Con caché local, la escritura queda guardada al instante en el teléfono.
    // Si no hay señal, la promesa espera; a los 5 s seguimos y se sincroniza solo.
    const escrituras = Promise.all([setDoc(ref, registro), setDoc(doc(colEvidencias, ref.id), evidencia)]);
    const resultado = await Promise.race([
      escrituras.then(() => "ok"),
      new Promise((r) => setTimeout(() => r("pendiente"), 5000))
    ]);

    mostrarExito({ ...registro, firma: evidencia.firma, foto: estado.foto }, resultado === "pendiente");
    limpiarFormulario();
  } catch (e) {
    console.error(e);
    toast("No se pudo guardar: " + (e.code || e.message), true);
  } finally {
    btnRegistrar.classList.remove("loading");
    $(".btn-label").textContent = "Registrar entrega";
    validar();
  }
});

function mostrarExito(r, pendiente) {
  $("#resumen").innerHTML = `
    <div class="sum-head">
      <img class="sum-photo" src="${r.miniatura}" alt="">
      <div><span class="sum-name">${esc(r.nombre)}</span><span class="sum-id">C.C. ${esc(fmtCedula(r.cedula))}</span></div>
    </div>
    <div class="sum-grid">
      <div class="sum-cell"><span>Talla</span><b>${esc(r.talla)}</b></div>
      <div class="sum-cell"><span>Fecha</span><b>${fmtFecha(r.fechaMs)}</b></div>
      <div class="sum-cell"><span>Hora</span><b>${fmtHora(r.fechaMs)}</b></div>
    </div>
    <div class="sum-sign">
      <div><small>Firma del caficultor</small><strong>Recibido a satisfacción</strong></div>
      <img src="${r.firma}" alt="Firma registrada">
    </div>
    <span class="sum-by">Entregado por: ${esc(r.entregadoPor)}</span>`;
  irA("exito");
  if (pendiente) toast("Sin señal: quedó guardado en el teléfono y se subirá solo al volver la conexión.");
}

function limpiarFormulario() {
  inNombre.value = "";
  inCedula.value = "";
  buscarAsociado(); // con la cédula vacía solo limpia el aviso
  chkConfirmo.checked = false;
  $("#cedula-aviso").hidden = true;
  estado.duplicado = null;
  quitarFoto();
  borrarFirma();
}

// ---------- Historial ----------
let entregas = [];
let filtro = "hoy";
let historialIniciado = false;

function iniciarHistorial() {
  if (historialIniciado) return;
  historialIniciado = true;
  const q = query(colEntregas, orderBy("fechaMs", "desc"), limit(2000));
  onSnapshot(q, (snap) => {
    entregas = snap.docs.map((d) => ({ id: d.id, pendiente: d.metadata.hasPendingWrites, ...d.data() }));
    pintarHistorial();
  }, (e) => {
    console.error(e);
    toast("No se pudo cargar el historial: " + e.code, true);
  });
}

function inicioDe(tipo) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  if (tipo === "semana") d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // lunes
  return d.getTime();
}

function pintarHistorial() {
  const hoy = inicioDe("hoy");
  $("#st-hoy").textContent = entregas.filter((e) => e.fechaMs >= hoy).length;
  $("#st-total").textContent = entregas.length;
  $("#st-meta").textContent = META_TOTAL ? `de ${META_TOTAL}` : "";

  const lista = listaFiltrada();

  const cont = $("#lista");
  if (!lista.length) {
    cont.innerHTML = `<p class="empty">${entregas.length ? "No hay entregas con ese filtro." : "Aún no hay entregas registradas."}</p>`;
    return;
  }
  cont.innerHTML = lista.map((e) => `
    <button class="row" data-id="${e.id}">
      <img src="${e.miniatura || ""}" alt="">
      <span class="row-main">
        <span class="row-name">${esc(e.nombre)}</span>
        <span class="row-sub">C.C. ${esc(fmtCedula(e.cedula))} · ${filtro === "hoy" ? "" : fmtFecha(e.fechaMs) + " · "}${fmtHora(e.fechaMs)}${e.pendiente ? " · ⏳ por subir" : ""}</span>
      </span>
      <span class="row-talla">${esc(e.talla)}</span>
    </button>`).join("");
}

$("#buscar").addEventListener("input", pintarHistorial);
$$(".chip").forEach((c) => c.addEventListener("click", () => {
  $$(".chip").forEach((x) => x.classList.remove("on"));
  c.classList.add("on");
  filtro = c.dataset.filtro;
  pintarHistorial();
}));

$("#lista").addEventListener("click", async (ev) => {
  const fila = ev.target.closest(".row");
  if (!fila) return;
  const e = entregas.find((x) => x.id === fila.dataset.id);
  if (!e) return;
  const body = $("#detalle-body");
  body.innerHTML = `
    <img class="big-photo" id="det-foto" src="${e.miniatura || ""}" alt="Foto del asociado">
    <div class="sum-head" style="gap:0"><div><span class="sum-name">${esc(e.nombre)}</span><span class="sum-id">C.C. ${esc(fmtCedula(e.cedula))}</span></div></div>
    <div class="sum-grid">
      <div class="sum-cell"><span>Talla</span><b>${esc(e.talla)}</b></div>
      <div class="sum-cell"><span>Fecha</span><b>${fmtFecha(e.fechaMs)}</b></div>
      <div class="sum-cell"><span>Hora</span><b>${fmtHora(e.fechaMs)}</b></div>
    </div>
    <img class="big-sign" id="det-firma" alt="Firma del caficultor">
    <span class="sum-by">Entregado por: ${esc(e.entregadoPor)}</span>`;
  $("#detalle").showModal();
  try {
    const ev2 = await getDoc(doc(colEvidencias, e.id));
    if (ev2.exists()) {
      $("#det-foto").src = ev2.data().foto;
      $("#det-firma").src = ev2.data().firma;
    }
  } catch (err) { console.warn(err); }
});

// Lista según el filtro (Hoy / Semana / Todas) y la búsqueda
function listaFiltrada() {
  const texto = $("#buscar").value.trim().toLowerCase();
  const desde = filtro === "todas" ? 0 : inicioDe(filtro);
  return entregas.filter((e) =>
    e.fechaMs >= desde &&
    (!texto || e.nombre.toLowerCase().includes(texto) || e.cedula.includes(texto.replace(/\D/g, "") || "§"))
  );
}

// ---------- Descargar Excel con foto y firma ----------
function cargarScript(url) {
  return new Promise((ok, mal) => {
    if (window.ExcelJS) return ok();
    const s = document.createElement("script");
    s.src = url; s.onload = ok; s.onerror = () => mal(new Error("No se pudo cargar ExcelJS"));
    document.head.appendChild(s);
  });
}

// Reduce una imagen (dataURL) para que el Excel no pese demasiado
function reducirImagen(dataUrl, maxAncho, maxAlto, tipo = "image/jpeg") {
  return new Promise((ok) => {
    if (!dataUrl) return ok(null);
    const img = new Image();
    img.onload = () => {
      const esc = Math.min(1, maxAncho / img.width, maxAlto / img.height);
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * esc); c.height = Math.round(img.height * esc);
      const x = c.getContext("2d");
      x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(img, 0, 0, c.width, c.height);
      ok({ data: c.toDataURL(tipo, 0.8), w: c.width, h: c.height });
    };
    img.onerror = () => ok(null);
    img.src = dataUrl;
  });
}

let exportando = false;
$("#btn-csv").addEventListener("click", async () => {
  if (exportando) return;
  const lista = listaFiltrada();
  if (!lista.length) return toast("No hay entregas para descargar con este filtro.");
  exportando = true;
  try {
    toast("Preparando Excel…");
    await cargarScript("https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js");

    // 1) Traer foto y firma completas de cada entrega (de 10 en 10)
    const evid = {};
    for (let i = 0; i < lista.length; i += 10) {
      const lote = lista.slice(i, i + 10);
      const docs = await Promise.all(lote.map((e) => getDoc(doc(colEvidencias, e.id)).catch(() => null)));
      docs.forEach((d, k) => { evid[lote[k].id] = d && d.exists() ? d.data() : {}; });
      toast(`Preparando Excel… ${Math.min(i + 10, lista.length)} de ${lista.length}`);
    }

    // 2) Armar el libro
    const wb = new ExcelJS.Workbook();
    wb.creator = "Entrega de camisetas";
    const ws = wb.addWorksheet("Entregas", { views: [{ state: "frozen", ySplit: 1 }] });
    ws.columns = [
      { header: "#", key: "n", width: 5 },
      { header: "Foto", key: "foto", width: 18 },
      { header: "Nombre", key: "nombre", width: 32 },
      { header: "Cédula", key: "cedula", width: 16 },
      { header: "Talla", key: "talla", width: 8 },
      { header: "Entregado por", key: "por", width: 24 },
      { header: "Fecha", key: "fecha", width: 13 },
      { header: "Hora", key: "hora", width: 10 },
      { header: "Firma", key: "firma", width: 30 }
    ];
    const cab = ws.getRow(1);
    cab.height = 26;
    cab.eachCell((c) => {
      c.font = { bold: true, color: { argb: "FFFFFFFF" } };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F5C43" } };
      c.alignment = { vertical: "middle", horizontal: "center" };
    });

    const ALTO_PX = 100; // alto de cada fila en píxeles
    for (let i = 0; i < lista.length; i++) {
      const e = lista[i];
      const ev = evid[e.id] || {};
      const fila = ws.addRow({
        n: i + 1, nombre: e.nombre, cedula: e.cedula, talla: e.talla, por: e.entregadoPor,
        fecha: new Date(e.fechaMs).toLocaleDateString("es-CO"), hora: fmtHora(e.fechaMs)
      });
      fila.height = ALTO_PX * 0.75; // Excel mide el alto en puntos
      fila.eachCell((c) => { c.alignment = { vertical: "middle", horizontal: c.col === 3 ? "left" : "center", wrapText: true }; });
      fila.getCell("cedula").numFmt = "@";

      const foto = await reducirImagen(ev.foto || e.miniatura, 120, 90);
      if (foto) {
        const id = wb.addImage({ base64: foto.data, extension: "jpeg" });
        ws.addImage(id, { tl: { col: 1.05, row: i + 1.05 }, ext: { width: foto.w, height: foto.h }, editAs: "oneCell" });
      }
      const firma = await reducirImagen(ev.firma, 200, 85, "image/png");
      if (firma) {
        const id = wb.addImage({ base64: firma.data, extension: "png" });
        ws.addImage(id, { tl: { col: 8.05, row: i + 1.05 }, ext: { width: firma.w, height: firma.h }, editAs: "oneCell" });
      }
    }
    ws.autoFilter = { from: "A1", to: "I1" };
    ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:1" };

    // 3) Descargar
    const buf = await wb.xlsx.writeBuffer();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const nombreFiltro = { hoy: "hoy", semana: "semana", todas: "todas" }[filtro];
    a.download = `entregas-camisetas-${nombreFiltro}-${new Date().toISOString().slice(0, 10)}.xlsx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast(`Excel listo: ${lista.length} entregas.`);
  } catch (err) {
    console.error(err);
    toast("No se pudo generar el Excel: " + err.message, true);
  } finally {
    exportando = false;
  }
});

// ---------- Inicio ----------
requestAnimationFrame(ajustarFirma);
validar();
