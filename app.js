/* PSICOAPP v6.0 — pantalla. Los datos se piden al Apps Script y viven solo en memoria. */
'use strict';

/* ==================== 1. UTILIDADES ==================== */
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = n => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const num = v => Number(v) || 0;
const red = n => Math.round(num(n) * 100) / 100;
const suma = (l, k) => red(l.reduce((a, x) => a + num(x[k]), 0));
const fmtPeso = new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pesos = n => '$\u00a0' + fmtPeso.format(num(n)).replace(/,00$/, '');
const pesosLargo = n => '$ ' + fmtPeso.format(num(n));
const sinTilde = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const coincide = (q, ...campos) => sinTilde(q).split(/\s+/).every(p => campos.some(c => sinTilde(c).includes(p)));
const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const may = s => s.charAt(0).toUpperCase() + s.slice(1);
const aFecha = iso => { const [a, m, d] = iso.split('-').map(Number); return new Date(a, m - 1, d || 1); };
const aISO = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hoy = () => aISO(new Date());
const esFecha = s => /^\d{4}-\d{2}-\d{2}/.test(s || '');
const nombreMes = m => { const [a, n] = m.split('-'); return `${MESES[n - 1]} ${a}`; };
const mesCorto = m => { const [a, n] = m.split('-'); return `${may(MESES[n - 1].slice(0, 3))} ${a}`; };
const moverMes = (m, d) => { const [a, n] = m.split('-').map(Number); return aISO(new Date(a, n - 1 + d, 1)).slice(0, 7); };
const fechaCorta = iso => esFecha(iso) ? iso.slice(0, 10).split('-').reverse().join('/') : (iso || '');
const diaMes = iso => { const d = aFecha(iso); return `${d.getDate()} de ${MESES[d.getMonth()]}`; };
const diaLargo = iso => `${DIAS[aFecha(iso).getDay()]} ${diaMes(iso)}`;
const idOp = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');

const guardado = {
  leer(k) { try { return localStorage.getItem('psicoapp_' + k) || ''; } catch { return ''; } },
  poner(k, v) { try { v ? localStorage.setItem('psicoapp_' + k, v) : localStorage.removeItem('psicoapp_' + k); } catch { /* sin almacenamiento */ } }
};

/* ==================== 2. CONEXIÓN ==================== */
let token = guardado.leer('token');
let D = null;            // todos los datos
let leidoEl = 0;
let turnos = null;       // null = cargando, 'error', o lista

const U = {              // lo que se está mirando
  vista: 'inicio', mes: hoy().slice(0, 7), q: {}, estadoPac: 'Activo', modalidad: '', sesPaciente: '', sesVer: 'registradas',
  facVer: 'todas', facEntidad: '', deuda: 'total', medio: '', tipoEnt: ''
};

async function pedir(accion, datos, op) {
  let r;
  try {
    const resp = await fetch(window.PSICOAPP_API, {
      method: 'POST', redirect: 'follow', credentials: 'omit',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // tipo simple: Apps Script no acepta otro desde otra web
      body: JSON.stringify({ accion, datos, token, op })
    });
    const texto = await resp.text();
    try { r = JSON.parse(texto); } catch { throw new Error('config'); }
  } catch (e) {
    const err = new Error(e.message === 'config'
      ? 'El servidor no respondió como se esperaba. Revisá que el Apps Script esté publicado como "Yo" y "Cualquier persona".'
      : (navigator.onLine ? 'No se pudo conectar. Probá de nuevo en un momento.' : 'Sin conexión. Probá de nuevo cuando tengas señal.'));
    err.codigo = 'RED';
    throw err;
  }
  if (r.ok) {
    if (r.estado) { D = r.estado; leidoEl = Date.now(); }
    return r.r;
  }
  const err = new Error(r.e || 'Algo salió mal.');
  err.codigo = r.codigo;
  if (r.codigo === 'SESION') salir(r.e);
  throw err;
}

async function actualizar(callado) {
  document.querySelectorAll('.js-act .ic').forEach(i => i.classList.add('girando'));
  try {
    const primera = !D;
    await pedir('datos');
    // A principio de mes todavía se está cerrando el anterior
    const previo = moverMes(U.mes, -1);
    if (primera && !D.sesiones.some(s => s.Fecha.startsWith(U.mes)) && D.sesiones.some(s => s.Fecha.startsWith(previo))) U.mes = previo;
    cargarTurnos();
    pintar();
    if (!callado) avisar('Datos al día');
  } catch (e) {
    if (e.codigo === 'SESION') return;
    if (!D) pintarSinDatos(e.message);
    else if (!callado) avisar(e.message);
  } finally {
    document.querySelectorAll('.js-act .ic').forEach(i => i.classList.remove('girando'));
  }
}

async function cargarTurnos() {
  try { turnos = await pedir('turnos', 7); } catch (e) { if (e.codigo === 'SESION') return; turnos = 'error'; }
  pintar();
}

function salir(mensaje) {
  token = ''; D = null; turnos = null;
  guardado.poner('token', '');
  hojas.splice(0).forEach(h => h.dlg.remove());
  pintarEntrada(mensaje);
}

/* ==================== 3. REGLAS (las mismas que usa el servidor) ==================== */
const pac = id => D.pacientes.find(p => p.ID_Paciente === id);
const nom = p => p ? `${p.Nombre} ${p.Apellido}`.trim() : 'Paciente borrado';
const facturable = a => a === 'Realizada' || a === 'Ausente sin aviso';
const entidadDe = p => p.Modalidad === 'Particular' ? 'Particular' : (p.Modalidad === 'Instituto' ? (p.Instituto_Nombre || p.Obra_Social || 'Instituto') : (p.Obra_Social || 'Sin obra social'));
const mesCobro = c => String(c.Periodo || c.Fecha_Cobro).slice(0, 7);
const emitida = f => { const e = String(f?.Estado_Envio || '').trim(); return Boolean(f && (String(f.Nro_Factura || '').trim() || (e && e !== 'Borrador OK'))); };
const ordenPac = (a, b) => a.Apellido.localeCompare(b.Apellido, 'es') || a.Nombre.localeCompare(b.Nombre, 'es');
const activos = () => D.pacientes.filter(p => p.Estado !== 'Baja').sort(ordenPac);

function arancelDe(nombre, mes) {
  return D.aranceles.filter(a => a.Obra_Social === nombre && a.Periodo <= mes).sort((a, b) => b.Periodo.localeCompare(a.Periodo))[0];
}
function valorDe(p, mes) {
  if (p.Modalidad === 'Particular') return num(p.Honorario_Particular);
  const a = arancelDe(entidadDe(p), mes) || (p.Modalidad === 'Instituto' && p.Obra_Social ? arancelDe(p.Obra_Social, mes) : null);
  return a ? num(a.Valor_Unitario) : 0;
}

function saldo(id, mes) {
  const ses = D.sesiones.filter(s => s.ID_Paciente === id && (!mes || s.Fecha.startsWith(mes)));
  const cob = D.cobros.filter(c => c.ID_Paciente === id && (!mes || mesCobro(c) === mes));
  return red(suma(ses, 'Importe_Calculado') - suma(cob, 'Importe_Cobrado'));
}
function deudas(mes) {
  return D.pacientes.map(p => ({ p, debe: saldo(p.ID_Paciente, mes) })).filter(x => x.debe > 0.01).sort((a, b) => b.debe - a.debe);
}

function textoFactura(p, mes, cant, valor, subtotal) {
  return `Sesiones de Psicopedagogía para el beneficiario ${nom(p)} con DNI ${p.DNI || 'S/D'} correspondientes al mes de ${nombreMes(mes).replace(' ', '-')}\n` +
    `Cantidad de sesiones: ${cant}\nValor unitario: ${pesosLargo(valor)}\nSubtotal: ${pesosLargo(subtotal)}`;
}

function facturasDe(mes) {
  return D.pacientes.slice().sort(ordenPac).map(p => {
    const ses = D.sesiones.filter(s => s.ID_Paciente === p.ID_Paciente && s.Fecha.startsWith(mes) && facturable(s.Estado_Asistencia));
    const g = D.facturas.find(f => f.ID_Paciente === p.ID_Paciente && String(f.Periodo).startsWith(mes));
    if (!ses.length && !g) return null;
    const valor = valorDe(p, mes);
    const calc = { cant: ses.length, valor, subtotal: red(ses.length * valor) };
    const ya = emitida(g);
    const cambio = Boolean(g) && (num(g.Cant_Sesiones) !== calc.cant || Math.abs(num(g.Subtotal) - calc.subtotal) > 0.01);
    // Emitida: manda lo que se facturó. Borrador: si cambiaron las sesiones, el texto se rehace.
    const ver = ya ? { cant: num(g.Cant_Sesiones), valor: num(g.Valor_Unitario), subtotal: num(g.Subtotal) } : calc;
    const guardada = g && g.Texto_Generado && (ya || !cambio);
    const ok = Boolean(g && g.Verificado_OK === 'Si' && !cambio);
    return {
      p, g, calc, cambio, ya, ver, ok,
      texto: guardada ? g.Texto_Generado : textoFactura(p, mes, ver.cant, ver.valor, ver.subtotal),
      estado: ya ? 'facturadas' : (!calc.valor ? 'sinvalor' : (ok ? 'listas' : 'revisar'))
    };
  }).filter(Boolean);
}

function cumple(f) {
  if (!esFecha(f)) return null;
  const [a, m, d] = f.split('-').map(Number);
  const h = aFecha(hoy());
  const en = anio => { const x = new Date(anio, m - 1, d); return x.getMonth() === m - 1 ? x : new Date(anio, m, 0); }; // 29/2 → 28/2
  let x = en(h.getFullYear());
  if (x < h) x = en(h.getFullYear() + 1);
  const faltan = Math.round((x - h) / 86400000);
  const edad = x.getFullYear() - a;
  return { faltan, edad, hoyTiene: faltan === 0 ? edad : edad - 1, fecha: aISO(x) };
}
const cumplesEn = dias => activos().map(p => ({ p, c: cumple(p.Fecha_Nacimiento) })).filter(x => x.c && x.c.faltan <= dias).sort((a, b) => a.c.faltan - b.c.faltan);
const faltanTxt = n => n === 0 ? 'Hoy' : (n === 1 ? 'Mañana' : `En ${n} días`);

function monotributo() {
  const desde = moverMes(U.mes, -11);
  const excl = new Set(D.preferencias.excluidas);
  const movs = D.facturas.filter(emitida).map(f => ({ f, mes: String(f.Periodo || f.Fecha_Emision).slice(0, 7), fuera: excl.has(f.ID_Factura) }))
    .filter(x => x.mes >= desde && x.mes <= U.mes).sort((a, b) => b.mes.localeCompare(a.mes));
  const total = suma(movs.filter(x => !x.fuera).map(x => x.f), 'Subtotal');
  const cat = D.preferencias.categoria;
  const tope = num((D.topes.lista.find(t => t[0] === cat) || D.topes.lista[0])[1]);
  const sugerida = D.topes.lista.find(t => total <= num(t[1]));
  const d = new Date(), m = d.getMonth() + 1, a = d.getFullYear();
  const abierta = m === 1 || (m === 2 && d.getDate() <= 5) ? `Recategorización hasta el 5 de febrero: mirá lo facturado de enero a diciembre de ${a - 1}.`
    : (m === 7 || (m === 8 && d.getDate() <= 5) ? `Recategorización hasta el 5 de agosto: mirá lo facturado de julio de ${a - 1} a junio de ${a}.` : '');
  return { movs, total, cat, tope, pct: tope ? Math.round(total / tope * 1000) / 10 : 0, margen: red(tope - total), sugerida: sugerida ? sugerida[0] : '', abierta };
}

/* ==================== 4. HOJAS, AVISOS Y CONFIRMACIONES ==================== */
const hojas = [];
let volviendo = null;
let tToast;

function avisar(texto) {
  const t = $('#toast');
  t.textContent = texto;
  // Con una hoja abierta, el aviso tiene que ir adentro para quedar por encima
  (hojas.length ? hojas[hojas.length - 1].dlg : document.body).append(t);
  requestAnimationFrame(() => t.classList.add('ver'));
  clearTimeout(tToast);
  tToast = setTimeout(() => t.classList.remove('ver'), 3200);
}

// o: { titulo, html | dibujar(), pie, corto, enviar(datos, form), alAbrir(dlg) }
function abrir(o) {
  const dlg = document.createElement('dialog');
  if (o.corto) dlg.className = 'corto';
  const h = { ...o, dlg, sucia: false, op: idOp() };
  dlg.setAttribute('aria-labelledby', 'th' + h.op);
  const armar = () => {
    dlg.innerHTML = `<form novalidate autocomplete="off"><header><h2 id="th${h.op}" tabindex="-1">${esc(h.titulo)}</h2><button type="button" class="redondo" data-a="cerrar" aria-label="Cerrar">${ic('x')}</button></header>
      <div class="centro">${h.dibujar ? h.dibujar() : h.html}<p class="error" role="alert" hidden></p></div>${h.pie ? `<footer>${typeof h.pie === 'function' ? h.pie() : h.pie}</footer>` : ''}</form>`;
  };
  h.redibujar = () => { const y = $('.centro', dlg).scrollTop, t = $('#toast'), propio = dlg.contains(t); armar(); if (propio) dlg.append(t); $('.centro', dlg).scrollTop = y; h.alAbrir?.(dlg, h); };
  armar();
  document.body.append(dlg);
  dlg.addEventListener('cancel', e => { e.preventDefault(); cerrar(); });
  dlg.addEventListener('mousedown', e => { h.afuera = e.target === dlg; });
  dlg.addEventListener('click', e => { if (e.target === dlg && h.afuera) cerrar(); });
  dlg.addEventListener('input', () => { if (h.enviar) h.sucia = true; });
  $('form', dlg).addEventListener('submit', e => e.preventDefault());
  dlg.addEventListener('submit', e => { e.preventDefault(); enviarHoja(h); });
  hojas.push(h);
  history.pushState({ hoja: hojas.length }, '');
  dlg.showModal();
  $('h2', dlg).focus({ preventScroll: true });
  h.alAbrir?.(dlg, h);
  return h;
}

async function cerrar(forzar) {
  const h = hojas[hojas.length - 1];
  if (!h || h.ocupada) return false;
  if (!forzar && h.sucia && !await confirmar('¿Salir sin guardar?', 'Se pierde lo que escribiste.', 'Salir sin guardar', true)) return false;
  if (hojas[hojas.length - 1] !== h) return false;
  quitarHoja(h);
  await new Promise(ok => { volviendo = ok; history.back(); });
  return true;
}
function quitarHoja(h) {
  hojas.splice(hojas.indexOf(h), 1);
  document.body.append($('#toast'));
  h.dlg.close();
  h.dlg.remove();
  h.alCerrar?.();
}
async function cerrarTodas() { while (hojas.length) if (!await cerrar(true)) break; }

function confirmar(titulo, texto, boton, peligro) {
  return new Promise(ok => {
    let si = false;
    const h = abrir({ titulo, corto: true, html: `<p class="suave">${esc(texto)}</p>`, pie: `<button type="button" class="b" data-a="cerrar">Cancelar</button><button type="button" class="b p ${peligro ? 'mal' : ''}" data-a="confirmarSi">${esc(boton)}</button>` });
    h.si = async () => { si = true; await cerrar(true); ok(true); };
    h.alCerrar = () => { if (!si) setTimeout(() => ok(false), 60); }; // deja terminar la vuelta atrás
  });
}

function leerForm(dlg) {
  const d = {};
  new FormData($('form', dlg)).forEach((v, k) => { if (typeof v === 'string') d[k] = v; });
  return d;
}

async function enviarHoja(h, extra) {
  if (h.ocupada || !h.enviar) return;
  const form = $('form', h.dlg);
  const mal = form.querySelector(':invalid');
  const err = $('.error', h.dlg);
  if (mal) {
    const rot = mal.labels?.[0]?.textContent || 'los datos';
    err.textContent = mal.validity.valueMissing ? `Completá: ${rot}.` : `Revisá: ${rot}.`;
    err.hidden = false;
    mal.focus();
    return;
  }
  err.hidden = true;
  await ocupar(h, () => h.enviar({ ...leerForm(h.dlg), ...extra }, h));
}

// Bloquea la hoja mientras guarda; si falla, deja todo escrito para reintentar
async function ocupar(h, fn) {
  const bot = h.dlg.querySelectorAll('button, .subir input');
  const principal = $('footer .b.p', h.dlg);
  const antes = principal?.innerHTML;
  h.ocupada = true;
  bot.forEach(b => { b.disabled = true; });
  if (principal) principal.textContent = 'Guardando…';
  try {
    return await fn();
  } catch (e) {
    const err = $('.error', h.dlg);
    if (err && h.dlg.isConnected) { err.textContent = e.message; err.hidden = false; err.scrollIntoView({ block: 'nearest' }); } else if (e.codigo !== 'SESION') avisar(e.message);
  } finally {
    h.ocupada = false;
    if (h.dlg.isConnected) { bot.forEach(b => { b.disabled = false; }); if (principal) principal.innerHTML = antes; }
  }
}

// Guarda, cierra la hoja y refresca lo que quedó debajo
async function guardar(h, accion, datos, mensaje) {
  const r = await pedir(accion, datos, h.op);
  h.ocupada = false;
  await cerrar(true);
  pintar();
  avisar(typeof mensaje === 'function' ? mensaje(r) : mensaje);
  return r;
}

/* ==================== 5. CAMPOS DE FORMULARIO ==================== */
let nCampo = 0;
function campo(rotulo, nombre, valor, o = {}) {
  const id = 'c' + (++nCampo);
  const at = `id="${id}" name="${nombre}" ${o.req ? 'required' : ''} ${o.at || ''}`;
  let c;
  if (o.ops) c = `<select ${at}>${o.ops.map(x => { const [v, t] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(v)}" ${String(v) === String(valor ?? '') ? 'selected' : ''}>${esc(t)}</option>`; }).join('')}</select>`;
  else if (o.filas) c = `<textarea ${at} rows="${o.filas}">${esc(valor)}</textarea>`;
  else c = `<input ${at} type="${o.tipo || 'text'}" value="${esc(valor)}">`;
  return `<div class="campo ${o.m ? 'm' : ''}" ${o.si ? `data-si="${o.si}"` : ''}><label for="${id}">${esc(rotulo)}</label>${o.junto ? `<div class="junto">${c}${o.junto}</div>` : c}${o.ayuda ? `<small>${esc(o.ayuda)}</small>` : ''}</div>`;
}
function opciones(rotulo, nombre, valor, lista, si) {
  return `<div class="campo" role="radiogroup" aria-label="${esc(rotulo)}" ${si ? `data-si="${si}"` : ''}><span class="rot">${esc(rotulo)}</span><div class="ops">${lista.map(x => {
    const [v, t] = Array.isArray(x) ? x : [x, x];
    return `<label><input type="radio" name="${nombre}" value="${esc(v)}" ${v === valor ? 'checked' : ''}><span>${esc(t)}</span></label>`;
  }).join('')}</div></div>`;
}
function campoPaciente(valor, todos) {
  const l = activos();
  const p = valor && pac(valor);
  if (p && !l.includes(p)) l.unshift(p);
  if (todos) D.pacientes.filter(x => !l.includes(x)).sort(ordenPac).forEach(x => l.push(x));
  return campo('Paciente', 'ID_Paciente', valor, { req: true, ops: [['', 'Elegí…'], ...l.map(x => [x.ID_Paciente, `${x.Apellido}, ${x.Nombre}`])] });
}
const importeAt = 'inputmode="decimal" placeholder="Ej: 25.000"';
const paraCampo = n => num(n) ? fmtPeso.format(num(n)).replace(/,00$/, '') : '';
const ASISTENCIAS = [['Realizada', 'Vino'], ['Ausente sin aviso', 'Faltó sin aviso'], ['Ausente con aviso', 'Faltó con aviso'], 'Feriado', 'Suspendida'];
const asisTxt = a => (ASISTENCIAS.find(x => x[0] === a) || [a, a])[1] === 'Vino' ? 'Vino' : a === 'Ausente sin aviso' ? 'Faltó sin aviso' : a === 'Ausente con aviso' ? 'Faltó con aviso' : a;
const guardarPie = (texto, borrar) => `${borrar ? `<button type="button" class="b mal icono" data-a="${borrar}" aria-label="Borrar">${ic('trash-2')}</button>` : ''}<button type="button" class="b" data-a="cerrar">Cancelar</button><button type="submit" class="b p">${texto || 'Guardar'}</button>`;

/* ==================== 6. PANTALLAS ==================== */
const buscador = (k, texto) => `<div class="busca">${ic('search')}<input type="search" data-q="${k}" value="${esc(U.q[k])}" placeholder="${esc(texto)}" aria-label="${esc(texto)}" autocomplete="off"></div>`;
const filtro = (k, valor, ops, rotulo) => `<select data-f="${k}" aria-label="${esc(rotulo)}">${ops.map(x => { const [v, t] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(v)}" ${v === valor ? 'selected' : ''}>${esc(t)}</option>`; }).join('')}</select>`;
const seg = (k, valor, ops) => `<div class="seg" role="group">${ops.map(([v, t]) => `<button data-a="seg" data-k="${k}" data-v="${v}" aria-pressed="${v === valor}">${esc(t)}</button>`).join('')}</div>`;
const vacio = (t, boton = '') => `<div class="vacio"><p>${t}</p>${boton}</div>`;
const btn = (a, t, icono, cls = '', at = '') => `<button type="button" class="b ${cls}" data-a="${a}" ${at}>${icono ? ic(icono) : ''}${esc(t)}</button>`;
const mesSel = () => `<div class="mes"><button data-a="mes" data-v="-1" aria-label="Mes anterior">${ic('chevron-left')}</button><b aria-live="polite">${may(nombreMes(U.mes))}</b><button data-a="mes" data-v="1" aria-label="Mes siguiente">${ic('chevron-right')}</button></div>`;
const fila = (a, id, t, sub, der = '', extra = '') => `<button class="fila" data-a="${a}" data-id="${esc(id)}">${extra}<span class="t"><b>${t}</b>${sub ? `<span>${sub}</span>` : ''}</span>${der ? `<span class="d">${der}</span>` : ''}${ic('chevron-right')}</button>`;

const VISTAS = {
  inicio: { t: 'Inicio', i: 'house', html: vInicio },
  pacientes: { t: 'Pacientes', i: 'users', html: vPacientes, lista: lPacientes, accion: ['nuevoPaciente', 'Nuevo'] },
  sesiones: { t: 'Sesiones', i: 'calendar-days', html: vSesiones, lista: lSesiones, accion: ['nuevaSesion', 'Cargar'] },
  facturas: { t: 'Facturas', i: 'file-text', html: vFacturas, lista: lFacturas },
  cobros: { t: 'Cobros', i: 'wallet', html: vCobros, lista: lCobros, accion: ['nuevoCobro', 'Cobro'] },
  entidades: { t: 'Obras sociales', i: 'building-2', html: vEntidades, lista: lEntidades, accion: ['nuevaEntidad', 'Nueva'] },
  contador: { t: 'Contador', i: 'chart-column', html: vContador },
  mensajes: { t: 'Mensajes', i: 'message-circle', html: vMensajes },
  cumples: { t: 'Cumpleaños', i: 'cake', html: vCumples },
  mails: { t: 'Mails enviados', i: 'mail', html: vMails },
  ajustes: { t: 'Ajustes', i: 'settings', html: vAjustes }
};
const PRINCIPALES = ['inicio', 'pacientes', 'sesiones', 'facturas', 'cobros'];

function pintar() {
  if (!D) return;
  const v = VISTAS[U.vista];
  const boton = k => `<button data-a="ir" data-v="${k}" ${k === U.vista ? 'aria-current="page"' : ''}>${ic(VISTAS[k].i)}<span>${VISTAS[k].t}</span></button>`;
  if (!$('#app')) {
    $('#raiz').innerHTML = '<div id="app"><nav class="lateral" aria-label="Secciones"></nav><main><header class="cima"></header><div class="cuerpo"></div></main><nav class="abajo" aria-label="Secciones principales"></nav></div>';
  }
  $('.lateral').innerHTML = `<div class="marca"><img src="logo.png" alt="">PsicoApp</div>${PRINCIPALES.map(boton).join('')}<hr>${Object.keys(VISTAS).filter(k => !PRINCIPALES.includes(k)).map(boton).join('')}`;
  $('.abajo').innerHTML = PRINCIPALES.map(boton).join('');
  const girando = $('.js-act .girando') ? 'girando' : '';
  $('.cima').innerHTML = `<h1>${v.t}</h1>${v.accion ? btn(v.accion[0], v.accion[1], 'plus', 'p') : ''}<button class="redondo js-act" data-a="actualizar" aria-label="Actualizar datos">${ic('refresh-cw').replace('"ic"', `"ic ${girando}"`)}</button><button class="redondo solo-celu" data-a="mas" aria-label="Más secciones">${ic('menu')}</button>`;
  const foco = document.activeElement?.dataset?.q;
  $('.cuerpo').innerHTML = (navigator.onLine ? '' : '<p class="sin-red">Sin conexión. Podés mirar lo que ya está cargado.</p>') + v.html();
  if (foco && !hojas.length) { const i = $(`[data-q="${foco}"]`); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
  document.title = `${v.t} · PsicoApp`;
  hojas.forEach(h => { if (h.dibujar && !h.sucia && !h.ocupada) h.redibujar(); });
}
function pintarLista() { const l = $('#lista'); if (l) l.innerHTML = VISTAS[U.vista].lista(); }

function ir(vista) {
  if (!VISTAS[vista]) vista = 'inicio';
  if (vista !== U.vista) history.pushState({}, '', '#' + vista);
  U.vista = vista;
  pintar();
  window.scrollTo(0, 0);
}

/* ---------- Inicio ---------- */
function vInicio() {
  const h = hoy();
  const sesMes = D.sesiones.filter(s => s.Fecha.startsWith(U.mes));
  const facts = facturasDe(U.mes);
  const cobMes = D.cobros.filter(c => mesCobro(c) === U.mes);
  const debTotal = deudas();
  const total = suma(debTotal, 'debe');
  const sinValor = facts.filter(f => f.estado === 'sinvalor').length;
  const revisadas = facts.filter(f => f.ok || f.ya).length;
  const hechas = facts.filter(f => f.ya).length;
  const debMes = deudas(U.mes);
  const m = monotributo();
  const proximos = cumplesEn(14);
  const paso = (n, ok, t, sub, a, v) => `<button class="fila ${ok ? 'hecho' : ''}" data-a="${a}" data-v="${v}"><span class="n">${ok ? ic('check') : n}</span><span class="t"><b>${t}</b><span>${sub}</span></span>${ic('chevron-right')}</button>`;
  return `
    ${m.total > 0 && (m.pct >= 80 || m.abierta) ? `<button class="nota-caja ${m.pct >= 100 ? 'mal' : ''}" data-a="ir" data-v="contador">${ic('triangle-alert')}<span>Monotributo categoría ${esc(m.cat)}: usaste el ${String(m.pct).replace('.', ',')} % del tope. ${esc(m.abierta)}</span></button>` : ''}
    <div class="dos"><div>
      <div class="sec"><h2>Hoy, ${diaLargo(h)}</h2></div>
      <div class="panel">${turnosHtml(h, h, 'No hay turnos en el calendario para hoy.')}</div>
      ${proximos.length ? `<div class="sec"><h2>Cumpleaños cerca</h2>${btn('ir', 'Ver todos', '', 'liso', 'data-v="cumples"')}</div><div class="panel">${proximos.slice(0, 4).map(filaCumple).join('')}</div>` : ''}
    </div><div>
      <div class="sec"><h2>El mes</h2>${mesSel()}</div>
      <div class="plata"><div><span class="suave">Te deben en total</span><div class="grande">${pesos(total)}</div></div>
        <dl><div><dt>Cobrado del mes</dt><dd>${pesos(suma(cobMes, 'Importe_Cobrado'))}</dd></div><div><dt>Trabajado en el mes</dt><dd>${pesos(suma(sesMes, 'Importe_Calculado'))}</dd></div></dl></div>
      <div class="panel pasos">
        ${paso(1, sesMes.length > 0 && !sinValor, 'Sesiones y valores', sinValor ? `${plural(sinValor, 'paciente sin valor cargado', 'pacientes sin valor cargado')}` : plural(sesMes.length, 'sesión cargada', 'sesiones cargadas'), 'ir', sinValor ? 'entidades' : 'sesiones')}
        ${paso(2, facts.length > 0 && revisadas === facts.length, 'Revisar los textos', `${revisadas} de ${facts.length} revisados`, 'irFacturas', 'revisar')}
        ${paso(3, facts.length > 0 && hechas === facts.length, 'Facturar en ARCA', `${hechas} de ${facts.length} facturadas`, 'irFacturas', 'listas')}
        ${paso(4, sesMes.length > 0 && !debMes.length, 'Cobrar', debMes.length ? `Falta cobrar ${pesos(suma(debMes, 'debe'))} de este mes` : (sesMes.length ? 'Mes cobrado' : 'Todavía no hay nada para cobrar'), 'irDeudas', 'mes')}
      </div>
    </div></div>`;
}

function turnosHtml(desde, hasta, sinNada) {
  if (turnos === null) return vacio('Leyendo el calendario…');
  if (turnos === 'error') return vacio('No se pudo leer el calendario.', btn('reintentarTurnos', 'Reintentar', 'refresh-cw'));
  const l = turnos.filter(t => t.fecha >= desde && t.fecha <= hasta && pac(t.id));
  if (!l.length) return vacio(sinNada, btn('agendar', 'Agendar turnos', 'calendar-plus'));
  return l.map(t => {
    const s = D.sesiones.find(x => x.ID_Paciente === t.id && x.Fecha === t.fecha);
    const i = turnos.indexOf(t);
    const pasado = t.fecha <= hoy();
    return `<div class="fila turno"><span class="hora">${esc(t.hora)}</span><span class="t"><b>${esc(nom(pac(t.id)))}</b><span>${t.fecha === hoy() ? esc(entidadDe(pac(t.id))) : may(diaLargo(t.fecha))}</span></span>
      ${s ? `<button class="b" data-a="verSesion" data-id="${esc(s.ID_Sesion)}">${ic('check')}${esc(asisTxt(s.Estado_Asistencia))}</button>` : `<button class="redondo" data-a="menuTurno" data-i="${i}" aria-label="Más opciones del turno de ${esc(nom(pac(t.id)))}">${ic('ellipsis')}</button>
      ${pasado ? `<span class="fila-b">${[['Realizada', 'Vino', 'p'], ['Ausente sin aviso', 'Faltó', ''], ['Ausente con aviso', 'Avisó', '']].map(x => `<button class="b ${x[2]}" data-a="asistencia" data-i="${i}" data-v="${x[0]}">${x[1]}</button>`).join('')}</span>` : ''}`}</div>`;
  }).join('');
}
const filaCumple = ({ p, c }) => `<div class="fila"><span class="t"><b>${esc(nom(p))}</b><span>Cumple ${c.edad} el ${diaMes(c.fecha)}</span></span><span class="est ${c.faltan <= 1 ? 'aviso' : ''}">${faltanTxt(c.faltan)}</span><button class="redondo" data-a="saludar" data-id="${esc(p.ID_Paciente)}" aria-label="Saludar por WhatsApp a ${esc(p.Nombre)}">${ic('message-circle')}</button></div>`;

/* ---------- Pacientes ---------- */
function vPacientes() {
  return `<div class="barra">${buscador('pacientes', 'Buscar por nombre, DNI u obra social')}${filtro('modalidad', U.modalidad, [['', 'Toda modalidad'], 'Obra Social', 'Instituto', 'Particular'], 'Modalidad')}${filtro('estadoPac', U.estadoPac, [['Activo', 'Activos'], ['Baja', 'De baja'], ['', 'Todos']], 'Estado')}</div><div id="lista">${lPacientes()}</div>`;
}
function lPacientes() {
  const l = D.pacientes.filter(p => (!U.estadoPac || (U.estadoPac === 'Baja') === (p.Estado === 'Baja')) && (!U.modalidad || p.Modalidad === U.modalidad) &&
    coincide(U.q.pacientes || '', nom(p), p.DNI, entidadDe(p), p.Obra_Social, p.Condicion_Pactada)).sort(ordenPac);
  if (!D.pacientes.length) return `<div class="panel">${vacio('Todavía no hay pacientes.', btn('nuevoPaciente', 'Cargar el primero', 'plus', 'p'))}</div>`;
  if (!l.length) return `<div class="panel">${vacio('Ningún paciente coincide con la búsqueda.')}</div>`;
  return `<p class="suave chico" style="margin:0 0 8px 4px">${plural(l.length, 'paciente', 'pacientes')}</p><div class="panel">${l.map(p => {
    const s = saldo(p.ID_Paciente);
    return fila('ficha', p.ID_Paciente, esc(`${p.Apellido}, ${p.Nombre}`), esc(entidadDe(p)), (p.Estado === 'Baja' ? '<span class="est">De baja</span>' : '') + (s > 0.01 ? `<span class="est aviso">Debe ${pesos(s)}</span>` : ''));
  }).join('')}</div>`;
}

function verFicha(id) {
  abrir({
    titulo: nom(pac(id)),
    dibujar() {
      const p = pac(id);
      if (!p) return vacio('Este paciente ya no está.');
      const ses = D.sesiones.filter(s => s.ID_Paciente === id).sort((a, b) => b.Fecha.localeCompare(a.Fecha));
      const fac = D.facturas.filter(f => f.ID_Paciente === id).sort((a, b) => b.Periodo.localeCompare(a.Periodo));
      const cob = D.cobros.filter(c => c.ID_Paciente === id).sort((a, b) => b.Fecha_Cobro.localeCompare(a.Fecha_Cobro));
      const s = saldo(id), c = cumple(p.Fecha_Nacimiento);
      const dato = (k, v, todo) => v ? `<div class="${todo ? 'todo' : ''}"><dt>${k}</dt><dd>${esc(v)}</dd></div>` : '';
      const tope = this.todo ? Infinity : 6;
      return `<div class="fila-b" style="margin-bottom:12px"><span class="est">${esc(entidadDe(p))}</span>${p.Estado === 'Baja' ? '<span class="est mal">De baja</span>' : ''}<span class="est ${s > 0.01 ? 'aviso' : 'ok'}">${s > 0.01 ? 'Debe ' + pesos(s) : (s < -0.01 ? 'A favor ' + pesos(-s) : 'Al día')}</span></div>
        <div class="fila-b">${btn('nuevaSesion', 'Sesión', 'plus', 'p', `data-id="${esc(id)}"`)}${btn('nuevoCobro', 'Cobro', 'plus', '', `data-id="${esc(id)}"`)}${s > 0.01 ? btn('reclamar', 'Pedir pago', 'message-circle', '', `data-id="${esc(id)}"`) : ''}${btn('escribir', 'Mensaje', 'message-circle', '', `data-id="${esc(id)}"`)}</div>
        <dl class="datos">${dato('DNI', p.DNI)}${dato('Nacimiento', p.Fecha_Nacimiento && fechaCorta(p.Fecha_Nacimiento) + (c ? ` (${c.hoyTiene} años)` : ''))}${dato('Teléfono', p.Telefono_Tutor)}${dato('Email', p.Email)}${p.Modalidad === 'Instituto' ? dato('Obra social', p.Obra_Social) : ''}${dato('N.º de afiliado', p.Nro_Afiliado)}${dato('Plan', p.Plan_OS)}${dato('CUIT titular', p.CUIT_Titular)}${p.Modalidad === 'Particular' ? dato('Honorario', num(p.Honorario_Particular) ? pesos(p.Honorario_Particular) + ' por sesión' : '') : ''}${dato('Alta', fechaCorta(p.Fecha_Alta))}${dato('Baja', fechaCorta(p.Fecha_Baja))}${dato('Condición pactada', p.Condicion_Pactada, 1)}${dato('Observaciones', p.Observaciones, 1)}</dl>
        <div class="sec"><h2>Sesiones</h2><span class="suave">${ses.length}</span></div><div class="panel">${ses.slice(0, tope).map(filaSesion).join('') || vacio('Sin sesiones.')}</div>
        <div class="sec"><h2>Facturas</h2><span class="suave">${fac.length}</span></div><div class="panel">${fac.slice(0, tope).map(f => fila('factura', id + '|' + f.Periodo.slice(0, 7), may(nombreMes(f.Periodo.slice(0, 7))), esc(f.Nro_Factura ? 'N.º ' + f.Nro_Factura : plural(num(f.Cant_Sesiones), 'sesión', 'sesiones')), `<span class="monto">${pesos(f.Subtotal)}</span>${emitida(f) ? '<span class="est ok">Facturada</span>' : '<span class="est">Borrador</span>'}`)).join('') || vacio('Sin facturas.')}</div>
        <div class="sec"><h2>Cobros</h2><span class="suave">${cob.length}</span></div><div class="panel">${cob.slice(0, tope).map(filaCobro).join('') || vacio('Sin cobros.')}</div>
        ${!this.todo && Math.max(ses.length, fac.length, cob.length) > 6 ? btn('verTodo', 'Ver historial completo', '', 'ancho') : ''}`;
    },
    pie: () => pac(id) ? `${btn('estadoPaciente', pac(id).Estado === 'Baja' ? 'Reactivar' : 'Dar de baja', '', pac(id).Estado === 'Baja' ? '' : 'mal', `data-id="${esc(id)}"`)}${btn('editarPaciente', 'Editar datos', 'pencil', 'p', `data-id="${esc(id)}"`)}` : ''
  });
}

function formPaciente(id) {
  const p = id ? pac(id) : { Modalidad: 'Obra Social', Fecha_Alta: hoy() };
  const ents = (tipo, actual) => {
    const l = D.entidades.filter(o => o.Tipo === tipo && (o.Estado !== 'Inactiva' || o.Nombre_OS === actual)).map(o => o.Nombre_OS).sort((a, b) => a.localeCompare(b, 'es'));
    if (actual && !l.includes(actual)) l.unshift(actual);
    return [['', 'Elegí…'], ...l];
  };
  const mas = tipo => `<button type="button" class="b" data-a="entidadRapida" data-v="${tipo}" aria-label="Crear ${tipo === 'Instituto' ? 'instituto' : 'obra social'}">${ic('plus')}</button>`;
  abrir({
    titulo: id ? 'Editar paciente' : 'Nuevo paciente',
    html: `<div class="campos">
      ${campo('Nombre', 'Nombre', p.Nombre, { req: true, m: 1, at: 'autocapitalize="words"' })}${campo('Apellido', 'Apellido', p.Apellido, { req: true, m: 1, at: 'autocapitalize="words"' })}
      ${campo('DNI', 'DNI', p.DNI, { m: 1, at: 'inputmode="numeric"' })}${campo('Nacimiento', 'Fecha_Nacimiento', p.Fecha_Nacimiento, { tipo: 'date', m: 1 })}
      ${campo('Teléfono del tutor', 'Telefono_Tutor', p.Telefono_Tutor, { tipo: 'tel', m: 1 })}${campo('Email', 'Email', p.Email, { tipo: 'email', m: 1 })}
      ${opciones('Modalidad', 'Modalidad', p.Modalidad, ['Obra Social', 'Instituto', 'Particular'])}
      ${campo('Instituto', 'Instituto_Nombre', p.Instituto_Nombre, { ops: ents('Instituto', p.Instituto_Nombre), junto: mas('Instituto'), si: 'Instituto' })}
      ${campo('Obra social', 'Obra_Social', p.Obra_Social, { ops: ents('Obra Social', p.Obra_Social), junto: mas('Obra Social'), si: 'Obra Social,Instituto' })}
      ${campo('N.º de afiliado', 'Nro_Afiliado', p.Nro_Afiliado, { m: 1, si: 'Obra Social,Instituto' })}${campo('Plan', 'Plan_OS', p.Plan_OS, { m: 1, si: 'Obra Social,Instituto' })}
      ${campo('CUIT del titular', 'CUIT_Titular', p.CUIT_Titular, { at: 'inputmode="numeric"', si: 'Obra Social,Instituto' })}
      ${campo('Honorario por sesión', 'Honorario_Particular', paraCampo(p.Honorario_Particular), { at: importeAt, si: 'Particular', ayuda: id ? 'Vale para las sesiones que cargues desde ahora.' : '' })}
      ${campo('Condición pactada', 'Condicion_Pactada', p.Condicion_Pactada, { at: 'placeholder="Ej: paga del 1 al 10, ajuste trimestral"' })}
      ${campo('Observaciones', 'Observaciones', p.Observaciones, { filas: 3 })}
      ${campo('Fecha de alta', 'Fecha_Alta', p.Fecha_Alta, { tipo: 'date', m: 1 })}</div>`,
    pie: guardarPie(),
    alAbrir: dlg => {
      const ver = () => {
        const m = $('[name=Modalidad]:checked', dlg).value;
        dlg.querySelectorAll('[data-si]').forEach(e => { e.hidden = !e.dataset.si.split(',').includes(m); });
      };
      dlg.addEventListener('change', e => { if (e.target.name === 'Modalidad') ver(); });
      ver();
    },
    enviar: (d, h) => {
      if (d.Modalidad === 'Obra Social' && !d.Obra_Social) throw new Error('Elegí la obra social.');
      if (d.Modalidad === 'Instituto' && !d.Instituto_Nombre) throw new Error('Elegí el instituto.');
      return guardar(h, 'guardarPaciente', { ...d, ID_Paciente: id || '', Estado: p.Estado, Fecha_Baja: p.Fecha_Baja }, id ? 'Cambios guardados' : 'Paciente cargado');
    }
  });
}

/* ---------- Obras sociales, institutos y valores ---------- */
function vEntidades() {
  return `<div class="barra">${mesSel()}${buscador('entidades', 'Buscar')}${filtro('tipoEnt', U.tipoEnt, [['', 'Todas'], ['Obra Social', 'Obras sociales'], ['Instituto', 'Institutos']], 'Tipo')}</div>
    <p class="suave chico" style="margin:0 4px 10px">El valor de la sesión sigue vigente hasta que cargues uno nuevo. No hace falta repetirlo cada mes.</p><div id="lista">${lEntidades()}</div>`;
}
function lEntidades() {
  const l = D.entidades.filter(o => (!U.tipoEnt || o.Tipo === U.tipoEnt) && coincide(U.q.entidades || '', o.Nombre_OS, o.CUIT_Facturacion)).sort((a, b) => a.Nombre_OS.localeCompare(b.Nombre_OS, 'es'));
  if (!l.length) return `<div class="panel">${D.entidades.length ? vacio('Nada coincide con la búsqueda.') : vacio('Todavía no hay obras sociales ni institutos.', btn('nuevaEntidad', 'Cargar la primera', 'plus', 'p'))}</div>`;
  return `<div class="panel">${l.map(o => {
    const a = arancelDe(o.Nombre_OS, U.mes);
    const cuantos = activos().filter(p => entidadDe(p) === o.Nombre_OS).length;
    return fila('entidad', o.ID_OS, esc(o.Nombre_OS), [o.Tipo === 'Instituto' ? 'Instituto' : '', plural(cuantos, 'paciente', 'pacientes'), o.Estado === 'Inactiva' ? 'Inactiva' : ''].filter(Boolean).join(' · '),
      a ? `<span class="monto">${pesos(a.Valor_Unitario)}</span><span class="suave chico">desde ${mesCorto(a.Periodo)}</span>` : (cuantos ? '<span class="est mal">Falta el valor</span>' : '<span class="est">Sin valor</span>'));
  }).join('')}</div>`;
}
function verEntidad(id) {
  const o = () => D.entidades.find(x => x.ID_OS === id);
  abrir({
    titulo: o().Nombre_OS,
    dibujar() {
      const e = o();
      this.titulo = e.Nombre_OS;
      const as = D.aranceles.filter(a => a.Obra_Social === e.Nombre_OS).sort((a, b) => b.Periodo.localeCompare(a.Periodo));
      const dato = (k, v) => v ? `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>` : '';
      return `<dl class="datos">${dato('Tipo', e.Tipo)}${dato('CUIT', e.CUIT_Facturacion)}${dato('Mail de facturación', e.Email_Facturacion)}${dato('Presentación', e.Dias_Presentacion)}${dato('Liquidación', e.Modalidad_Liquidacion)}${dato('Estado', e.Estado)}</dl>
        <div class="sec"><h2>Valor de la sesión</h2>${btn('nuevoArancel', 'Nuevo valor', 'plus', '', `data-v="${esc(e.Nombre_OS)}"`)}</div>
        <div class="panel">${as.map(a => `<div class="fila"><span class="t"><b>Desde ${nombreMes(a.Periodo)}</b>${a.Observaciones ? `<span>${esc(a.Observaciones)}</span>` : ''}</span><span class="monto">${pesos(a.Valor_Unitario)}</span></div>`).join('') || vacio('Todavía no tiene un valor cargado.')}</div>`;
    },
    pie: () => btn('editarEntidad', 'Editar datos', 'pencil', 'p', `data-id="${esc(id)}"`)
  });
}
function formEntidad(id, tipo, alCrear) {
  const o = id ? D.entidades.find(x => x.ID_OS === id) : { Tipo: tipo || U.tipoEnt || 'Obra Social', Estado: 'Activa', Modalidad_Liquidacion: 'Mensual' };
  abrir({
    titulo: id ? 'Editar datos' : (o.Tipo === 'Instituto' && alCrear ? 'Nuevo instituto' : (alCrear ? 'Nueva obra social' : 'Nueva obra social o instituto')),
    html: `<div class="campos">${opciones('Tipo', 'Tipo', o.Tipo, ['Obra Social', 'Instituto'])}${campo('Nombre', 'Nombre_OS', o.Nombre_OS, { req: true, ayuda: id ? 'Si lo cambiás, se actualiza también en los pacientes y valores.' : '' })}
      ${campo('CUIT', 'CUIT_Facturacion', o.CUIT_Facturacion, { m: 1, at: 'inputmode="numeric"' })}${campo('Liquidación', 'Modalidad_Liquidacion', o.Modalidad_Liquidacion, { m: 1 })}
      ${campo('Mail de facturación', 'Email_Facturacion', o.Email_Facturacion, { tipo: 'email' })}${campo('Días de presentación', 'Dias_Presentacion', o.Dias_Presentacion, { at: 'placeholder="Ej: del 1 al 10"' })}
      ${id ? opciones('Estado', 'Estado', o.Estado === 'Inactiva' ? 'Inactiva' : 'Activa', ['Activa', 'Inactiva']) : ''}</div>`,
    pie: guardarPie(),
    enviar: async (d, h) => { const r = await guardar(h, 'guardarEntidad', { ...d, ID_OS: id || '' }, 'Guardado'); alCrear?.(r.nombre, d.Tipo); }
  });
}
function formArancel(nombre) {
  abrir({
    titulo: 'Nuevo valor', corto: true,
    html: `<p class="suave" style="margin-bottom:14px">${esc(nombre)}</p><div class="campos">${campo('Valor por sesión', 'Valor_Unitario', '', { req: true, at: importeAt })}${campo('Desde qué mes', 'Periodo', U.mes, { ops: [-3, -2, -1, 0, 1, 2].map(n => { const m = moverMes(U.mes, n); return [m, may(nombreMes(m))]; }) })}${campo('Nota (opcional)', 'Observaciones', '')}</div><p class="suave chico" style="margin-top:12px">Las sesiones sin facturar desde ese mes se recalculan solas.</p>`,
    pie: guardarPie(),
    enviar: (d, h) => guardar(h, 'guardarArancel', { ...d, Obra_Social: nombre }, r => r.recalculadas ? `Valor guardado. ${plural(r.recalculadas, 'sesión actualizada', 'sesiones actualizadas')}` : 'Valor guardado')
  });
}

/* ---------- Sesiones ---------- */
function vSesiones() {
  const reg = U.sesVer === 'registradas';
  return `<div class="barra">${seg('sesVer', U.sesVer, [['registradas', 'Registradas'], ['turnos', 'Próximos turnos']])}</div>
    ${reg ? `<div class="barra">${mesSel()}${btn('variasFechas', 'Varias', 'calendar-range', '', 'aria-label="Cargar varias fechas"')}</div><div class="barra junta">${buscador('sesiones', 'Buscar en notas')}${filtro('sesPaciente', U.sesPaciente, [['', 'Todos'], ...D.pacientes.slice().sort(ordenPac).map(p => [p.ID_Paciente, `${p.Apellido}, ${p.Nombre}`])], 'Paciente')}</div><div id="lista">${lSesiones()}</div>`
    : `<div class="barra">${btn('agendar', 'Agendar turnos', 'calendar-plus')}</div><div id="lista">${lSesiones()}</div>`}`;
}
function filaSesion(s) {
  const cls = s.Estado_Asistencia === 'Realizada' ? 'ok' : (s.Estado_Asistencia === 'Ausente sin aviso' ? 'aviso' : '');
  const v = num(s.Importe_Calculado);
  return fila('verSesion', s.ID_Sesion, this === 'mes' ? esc(nom(pac(s.ID_Paciente)) || s.Paciente) : fechaCorta(s.Fecha), s.Evolucion_Notas ? `<span class="nota">${esc(s.Evolucion_Notas)}</span>` : '',
    `<span class="est ${cls}">${esc(asisTxt(s.Estado_Asistencia))}</span><span class="suave chico">${v ? pesos(v) + (s.Pago_Realizado === 'Si' ? ' · pagada' : '') : (facturable(s.Estado_Asistencia) ? 'Sin valor' : 'No se cobra')}</span>`);
}
function lSesiones() {
  if (U.sesVer === 'turnos') return `<div class="panel">${turnosHtml(hoy(), '9999', 'No hay turnos en los próximos 7 días.')}</div>`;
  const l = D.sesiones.filter(s => s.Fecha.startsWith(U.mes) && (!U.sesPaciente || s.ID_Paciente === U.sesPaciente) && coincide(U.q.sesiones || '', s.Evolucion_Notas, s.Paciente))
    .sort((a, b) => b.Fecha.localeCompare(a.Fecha) || a.Paciente.localeCompare(b.Paciente, 'es'));
  if (!l.length) return `<div class="panel">${vacio(U.q.sesiones || U.sesPaciente ? 'No hay sesiones con ese filtro.' : `No hay sesiones en ${nombreMes(U.mes)}.`)}</div>`;
  const dias = [...new Set(l.map(s => s.Fecha))];
  return `<p class="suave chico" style="margin:0 0 4px 4px">${plural(l.length, 'sesión', 'sesiones')} · ${pesos(suma(l, 'Importe_Calculado'))}</p>` +
    dias.map(d => `<div class="sec" style="margin-top:14px"><h2>${may(diaLargo(d))}</h2></div><div class="panel" style="margin-bottom:0">${l.filter(s => s.Fecha === d).map(filaSesion, 'mes').join('')}</div>`).join('');
}
function formSesion(id, idPac, previa) {
  const s = id ? D.sesiones.find(x => x.ID_Sesion === id) : { ID_Paciente: idPac || '', Fecha: U.mes === hoy().slice(0, 7) || idPac ? hoy() : U.mes + '-01', Estado_Asistencia: 'Realizada', ...previa };
  if (!s) return;
  const fact = s.Estado_Facturacion === 'Facturada';
  abrir({
    titulo: id ? `${nom(pac(s.ID_Paciente))}` : 'Cargar sesión', idSesion: id,
    html: `${fact ? `<p class="nota-caja info">${ic('file-text')}<span>Ya está facturada. Podés escribir la nota; el importe no cambia.</span></p>` : ''}<div class="campos">${campoPaciente(s.ID_Paciente, id)}${campo('Fecha', 'Fecha', s.Fecha, { tipo: 'date', req: true })}${opciones('Asistencia', 'Estado_Asistencia', s.Estado_Asistencia, ASISTENCIAS)}${campo('Evolución y notas', 'Evolucion_Notas', s.Evolucion_Notas, { filas: 6 })}</div>`,
    pie: guardarPie('Guardar', id ? 'borrarSesion' : ''),
    enviar: async (d, h) => {
      const doble = D.sesiones.find(x => x.ID_Paciente === d.ID_Paciente && x.Fecha === d.Fecha && x.ID_Sesion !== id);
      if (doble && !await confirmar('Ya hay una sesión ese día', `${nom(pac(d.ID_Paciente))} tiene otra sesión cargada el ${diaMes(d.Fecha)}.`, 'Guardar igual')) return;
      if (fact && !facturable(d.Estado_Asistencia) && !await confirmar('Esta sesión ya se facturó', 'Si la pasás a una que no se cobra, la factura y las sesiones no van a coincidir.', 'Cambiar igual', true)) return;
      h.ocupada = true;
      await guardar(h, 'guardarSesion', { ...d, ID_Sesion: id || '' }, 'Sesión guardada');
    }
  });
}
function formVarias(idPac) {
  const sel = new Set();
  const h = abrir({
    titulo: 'Varias fechas', mes: U.mes, sel,
    html: `<div class="campos">${campoPaciente(idPac || U.sesPaciente)}${opciones('Asistencia para todas', 'Estado_Asistencia', 'Realizada', ASISTENCIAS.slice(0, 3))}</div><div class="js-cal" style="margin-top:16px"></div>`,
    pie: `<button type="button" class="b" data-a="cerrar">Cancelar</button><button type="submit" class="b p js-n">Elegí los días</button>`,
    alAbrir: (dlg, yo) => {
      yo.cal = () => {
        const [a, m] = yo.mes.split('-').map(Number);
        const idp = $('[name=ID_Paciente]', dlg).value;
        const ya = new Set(D.sesiones.filter(s => s.ID_Paciente === idp && s.Fecha.startsWith(yo.mes)).map(s => s.Fecha));
        const vacios = (new Date(a, m - 1, 1).getDay() + 6) % 7;
        $('.js-cal', dlg).innerHTML = `<div class="sec" style="margin:0"><div class="mes"><button type="button" data-a="mesCal" data-v="-1" aria-label="Mes anterior">${ic('chevron-left')}</button><b>${may(nombreMes(yo.mes))}</b><button type="button" data-a="mesCal" data-v="1" aria-label="Mes siguiente">${ic('chevron-right')}</button></div></div>
          <div class="cal">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => `<span>${x}</span>`).join('')}${'<i></i>'.repeat(vacios)}${Array.from({ length: new Date(a, m, 0).getDate() }, (_, i) => {
          const f = `${yo.mes}-${String(i + 1).padStart(2, '0')}`;
          return `<button type="button" data-a="dia" data-v="${f}" class="${ya.has(f) ? 'ya' : ''}" aria-pressed="${sel.has(f)}" aria-label="${diaLargo(f)}${ya.has(f) ? ', ya tiene sesión' : ''}">${i + 1}</button>`;
        }).join('')}</div>${ya.size ? '<p class="suave chico">El punto naranja marca días que ya tienen sesión.</p>' : ''}`;
        $('.js-n', dlg).textContent = sel.size ? `Guardar ${plural(sel.size, 'sesión', 'sesiones')}` : 'Elegí los días';
      };
      dlg.addEventListener('change', e => { if (e.target.name === 'ID_Paciente') yo.cal(); });
      yo.cal();
    },
    enviar: (d, yo) => {
      if (!sel.size) throw new Error('Tocá al menos un día en el calendario.');
      return guardar(yo, 'guardarSesionesMasivas', { ID_Paciente: d.ID_Paciente, items: [...sel].sort().map(Fecha => ({ Fecha, Estado_Asistencia: d.Estado_Asistencia })) }, r => `${plural(r.cantidad, 'sesión guardada', 'sesiones guardadas')}`);
    }
  });
  return h;
}
function formTurnos() {
  abrir({
    titulo: 'Agendar turnos',
    html: `<div class="campos">${campoPaciente(U.sesPaciente)}${campo('Primer turno', 'fecha', hoy(), { tipo: 'date', req: true, m: 1 })}${campo('Hora', 'hora', '15:00', { tipo: 'time', req: true, m: 1 })}${campo('Se repite', 'semanas', '12', { m: 1, ops: [['1', 'Una sola vez'], ['4', '4 semanas'], ['8', '8 semanas'], ['12', '12 semanas'], ['20', '20 semanas'], ['40', '40 semanas']] })}${campo('Duración', 'minutos', '45', { m: 1, ops: [['30', '30 minutos'], ['45', '45 minutos'], ['50', '50 minutos'], ['60', '1 hora'], ['90', '1 hora y media']] })}</div><p class="suave chico" style="margin-top:12px">Se crean en Google Calendar, con el nombre y la inicial del apellido.</p>`,
    pie: guardarPie('Agendar'),
    enviar: async (d, h) => { await guardar(h, 'crearTurnos', { ...d, id: d.ID_Paciente }, 'Turnos agendados'); cargarTurnos(); }
  });
}

/* ---------- Facturas ---------- */
const EST_FAC = { revisar: ['Por revisar', 'aviso'], listas: ['Lista para facturar', ''], facturadas: ['Facturada', 'ok'], sinvalor: ['Falta el valor', 'mal'] };
function facturasFiltradas() {
  return facturasDe(U.mes).filter(f => !U.facEntidad || (U.facEntidad[0] === '*' ? f.p.Modalidad === U.facEntidad.slice(1) : entidadDe(f.p) === U.facEntidad));
}
function vFacturas() {
  const t = facturasFiltradas();
  const n = k => t.filter(f => f.estado === k || (k === 'revisar' && f.estado === 'sinvalor')).length;
  const ents = [...new Set(facturasDe(U.mes).filter(f => f.p.Modalidad !== 'Particular').map(f => entidadDe(f.p)))].sort((a, b) => a.localeCompare(b, 'es'));
  return `<div class="barra">${mesSel()}${filtro('facEntidad', U.facEntidad, [['', 'Todas las obras sociales'], ['*Particular', 'Particulares'], ['*Instituto', 'Todos los institutos'], ...ents], 'Obra social')}${t.length ? btn('compartirTodo', 'Compartir todo', 'share-2') : ''}</div>
    <div class="barra">${seg('facVer', U.facVer, [['todas', `Todas ${t.length}`], ['revisar', `Por revisar ${n('revisar')}`], ['listas', `Listas ${n('listas')}`], ['facturadas', `Facturadas ${n('facturadas')}`]])}</div><div id="lista">${lFacturas()}</div>`;
}
function lFacturas() {
  const t = facturasFiltradas();
  const l = t.filter(f => U.facVer === 'todas' || f.estado === U.facVer || (U.facVer === 'revisar' && f.estado === 'sinvalor'));
  if (!l.length) return `<div class="panel">${vacio(!t.length ? `No hay sesiones para facturar en ${nombreMes(U.mes)}.` : { revisar: 'No queda nada por revisar.', listas: 'No hay facturas listas para emitir.', facturadas: 'Todavía no hay facturas emitidas.' }[U.facVer])}</div>`;
  return `<p class="suave chico" style="margin:0 0 8px 4px">Total ${pesos(red(l.reduce((a, f) => a + f.ver.subtotal, 0)))}</p><div class="panel">${l.map(f => fila('factura', f.p.ID_Paciente + '|' + U.mes, esc(`${f.p.Apellido}, ${f.p.Nombre}`),
    `${esc(entidadDe(f.p))} · ${plural(f.ver.cant, 'sesión', 'sesiones')}${f.ya && f.g.Nro_Factura ? ' · N.º ' + esc(f.g.Nro_Factura) : ''}`,
    `<span class="monto">${f.ver.valor ? pesos(f.ver.subtotal) : '—'}</span><span class="est ${EST_FAC[f.estado][1]}">${EST_FAC[f.estado][0]}</span>`)).join('')}</div>`;
}

const buscarFactura = clave => { const [id, mes] = clave.split('|'); return facturasDe(mes).find(f => f.p.ID_Paciente === id); };
function verFactura(clave) {
  const mes = clave.split('|')[1];
  if (!buscarFactura(clave)) return avisar('Esa factura ya no tiene sesiones.');
  const p0 = buscarFactura(clave).p;
  abrir({
    titulo: nom(p0), clave, mes,
    dibujar() {
      const f = buscarFactura(clave);
      if (!f) return vacio('No hay sesiones para facturar.');
      return `<div class="fila-b" style="margin-bottom:12px"><span class="est ${EST_FAC[f.estado][1]}">${EST_FAC[f.estado][0]}</span><span class="est">${may(nombreMes(mes))}</span><span class="est">${esc(entidadDe(f.p))}</span></div>
        ${f.estado === 'sinvalor' ? `<p class="nota-caja mal">${ic('triangle-alert')}<span>Falta el valor de la sesión.</span></p>${f.p.Modalidad === 'Particular' ? btn('editarPaciente', 'Cargar el honorario', 'pencil', 'p', `data-id="${esc(f.p.ID_Paciente)}"`) : btn('nuevoArancel', 'Cargar el valor', 'plus', 'p', `data-v="${esc(entidadDe(f.p))}"`)}<div style="height:16px"></div>` : ''}
        ${f.ya && f.cambio ? `<div class="nota-caja">${ic('triangle-alert')}<span>Se facturó por ${pesos(f.ver.subtotal)}, pero con las sesiones de ahora daría ${pesos(f.calc.subtotal)}.</span></div>${btn('ajustarFactura', `Corregir a ${pesos(f.calc.subtotal)}`, '', '')}<div style="height:16px"></div>` : ''}
        ${!f.ya && f.g && f.g.Verificado_OK === 'Si' && f.cambio ? `<p class="nota-caja">${ic('triangle-alert')}<span>Cambiaron las sesiones o el valor. Revisá el texto de nuevo.</span></p>` : ''}
        <div class="datos" style="margin-top:0"><div><dt>${plural(f.ver.cant, 'sesión', 'sesiones')} × ${pesos(f.ver.valor)}</dt><dd style="font-size:22px;font-weight:750">${pesos(f.ver.subtotal)}</dd></div>${f.p.Condicion_Pactada ? `<div><dt>Condición pactada</dt><dd>${esc(f.p.Condicion_Pactada)}</dd></div>` : ''}</div>
        <div class="campos">${campo('Texto para la factura', 'Texto', f.texto, { filas: 7 })}</div>
        <div class="fila-b" style="margin-top:10px">${btn('facCopiar', 'Copiar', 'copy')}${btn('facWA', 'WhatsApp', 'message-circle')}${btn('facMail', 'Mail', 'mail')}${btn('facWord', 'Word', 'download')}${btn('facTxt', 'Texto', 'download')}</div>
        <div class="sec"><h2>Después de emitirla en ARCA</h2></div><div class="campos">${campo('Número de factura', 'nro', f.g ? f.g.Nro_Factura : '', { at: 'placeholder="0001-00000123" autocomplete="off"' })}</div>
        <label class="subir" style="margin-top:12px">${ic('upload')}<span><b>${f.g && f.g.URL_Factura ? 'Cambiar el archivo' : 'Adjuntar la factura'}</b><span class="suave chico">PDF o foto</span></span><input type="file" accept="application/pdf,image/*" data-archivo="factura"></label>
        ${f.g && f.g.URL_Factura ? `<a class="b ancho" style="margin-top:10px" href="${esc(f.g.URL_Factura)}" target="_blank" rel="noopener">${ic('external-link')}Ver el archivo</a>` : ''}
        ${f.ya ? `<div style="margin-top:14px">${btn('anularFactura', 'Volver a borrador', '', 'mal liso')}</div>` : ''}`;
    },
    pie: () => {
      const f = buscarFactura(clave);
      if (!f) return btn('cerrar', 'Cerrar');
      if (f.ya) return `<button type="button" class="b" data-a="cerrar">Cerrar</button>${btn('facGuardar', 'Guardar', '', 'p')}`;
      if (!f.calc.valor) return btn('cerrar', 'Cerrar');
      return f.ok ? `${btn('facDesmarcar', 'Revisar de nuevo')}${btn('facEmitir', 'Marcar facturada', 'check', 'p')}` : `${btn('facEmitir', 'Ya la facturé')}${btn('facOk', 'Texto revisado', 'check', 'p')}`;
    },
    enviar: () => {} // marca la hoja como editable, para avisar antes de salir
  });
}
async function guardarFac(h, extra, mensaje) {
  const d = leerForm(h.dlg);
  await ocupar(h, async () => {
    await pedir('guardarFactura', { ID_Paciente: h.clave.split('|')[0], Periodo: h.mes, Texto: d.Texto, nro: d.nro, ...extra }, idOp());
    h.sucia = false;
    h.ocupada = false;
    pintar();
    avisar(mensaje);
  });
}

function formMail(h) {
  const f = buscarFactura(h.clave), d = leerForm(h.dlg);
  const os = D.entidades.find(o => o.Nombre_OS === entidadDe(f.p)) || D.entidades.find(o => o.Nombre_OS === f.p.Obra_Social);
  const para = (f.p.Modalidad !== 'Particular' && os && os.Email_Facturacion) || f.p.Email;
  const conArchivo = f.g && f.g.URL_Factura;
  abrir({
    titulo: 'Enviar por mail',
    html: `<div class="campos">${campo('Para', 'para', para, { tipo: 'email', req: true })}${campo('Copia (opcional)', 'cc', '', { tipo: 'email' })}${campo('Asunto', 'asunto', `Facturación Psicopedagogía - ${nom(f.p)} (${mesCorto(h.mes)})`, { req: true })}${campo('Mensaje', 'Texto', d.Texto, { filas: 7, req: true })}</div>
      ${conArchivo ? '<label class="check" style="margin-top:10px"><input type="checkbox" name="adjuntar" value="1" checked>Adjuntar la factura</label>' : ''}
      ${f.ya ? '' : '<label class="check" style="margin-top:6px"><input type="checkbox" name="emitida" value="1">Además, marcarla como facturada</label>'}`,
    pie: guardarPie('Enviar mail'),
    enviar: async (x, yo) => { h.sucia = false; await guardar(yo, 'enviarMailFactura', { ...x, ID_Paciente: f.p.ID_Paciente, Periodo: h.mes, adjuntar: Boolean(x.adjuntar), emitida: Boolean(x.emitida) }, 'Mail enviado'); }
  });
}

/* ---------- Cobros ---------- */
function vCobros() {
  return `<div class="barra">${mesSel()}</div><div id="lista">${lCobros()}</div>`;
}
function filaCobro(c) {
  return fila('verCobro', c.ID_Cobro, this === 'mes' ? esc(c.Paciente) : fechaCorta(c.Fecha_Cobro), `${this === 'mes' ? fechaCorta(c.Fecha_Cobro) + ' · ' : ''}${esc(c.Medio_Pago)}${c.URL_Comprobante ? ' · con comprobante' : ''}`, `<span class="monto">${pesos(c.Importe_Cobrado)}</span>`);
}
function lCobros() {
  const mesD = U.deuda === 'mes';
  const ds = deudas(mesD ? U.mes : '');
  const todos = D.cobros.filter(c => mesCobro(c) === U.mes);
  const l = todos.filter(c => (!U.medio || c.Medio_Pago === U.medio) && coincide(U.q.cobros || '', c.Paciente, c.Comprobante_Ref)).sort((a, b) => b.Fecha_Cobro.localeCompare(a.Fecha_Cobro));
  const medios = [...new Set(D.cobros.map(c => c.Medio_Pago).filter(Boolean))].sort();
  return `<div class="sec"><h2>Falta cobrar ${pesos(suma(ds, 'debe'))}</h2>${seg('deuda', U.deuda, [['total', 'En total'], ['mes', 'Este mes']])}</div>
    <div class="panel">${ds.map(({ p, debe }) => `<div class="fila"><button class="t" data-a="ficha" data-id="${esc(p.ID_Paciente)}"><b>${esc(nom(p))}</b><span>${esc(entidadDe(p))}</span></button><span class="monto">${pesos(debe)}</span>
      <button class="redondo" data-a="reclamar" data-id="${esc(p.ID_Paciente)}" data-v="${mesD ? U.mes : ''}" aria-label="Pedir el pago por WhatsApp a ${esc(nom(p))}">${ic('message-circle')}</button><button class="redondo" data-a="nuevoCobro" data-id="${esc(p.ID_Paciente)}" data-v="${debe}" aria-label="Registrar el cobro de ${esc(nom(p))}">${ic('hand-coins')}</button></div>`).join('') || vacio('Nadie te debe nada.')}</div>
    <div class="sec"><h2>Cobrado del mes ${pesos(suma(todos, 'Importe_Cobrado'))}</h2>${todos.length ? btn('csvCobros', 'Descargar', 'download', 'liso') : ''}</div>
    ${todos.length > 5 ? `<div class="barra">${buscador('cobros', 'Buscar paciente')}${filtro('medio', U.medio, [['', 'Todos los medios'], ...medios], 'Medio de pago')}</div>` : ''}
    <div class="panel" id="cobros">${l.map(filaCobro, 'mes').join('') || vacio(todos.length ? 'Ningún cobro coincide.' : 'Todavía no hay cobros de este mes.')}</div>`;
}
function formCobro(idPac, monto) {
  const debe = idPac && !monto ? saldo(idPac) : num(monto);
  abrir({
    titulo: 'Registrar cobro', url: '',
    html: `<label class="subir">${ic('scan-text')}<span><b>Subir el comprobante</b><span class="suave chico js-lect">Foto o PDF. Completa el importe y la fecha solo.</span></span><input type="file" accept="application/pdf,image/*" data-archivo="comprobante"></label>
      <div class="campos" style="margin-top:16px">${campoPaciente(idPac, true)}${campo('Importe', 'Importe_Cobrado', debe > 0 ? paraCampo(debe) : '', { req: true, at: importeAt, m: 1 })}${campo('Fecha', 'Fecha_Cobro', hoy(), { tipo: 'date', req: true, m: 1 })}
      ${campo('Corresponde a', 'Periodo', U.mes, { ops: [...new Set([...Array.from({ length: 14 }, (_, i) => moverMes(hoy().slice(0, 7), 1 - i)), U.mes])].sort().reverse().map(m => [m, may(nombreMes(m))]) })}
      ${opciones('Medio de pago', 'Medio_Pago', 'Transferencia', ['Transferencia', 'Efectivo', 'Obra Social'])}${campo('N.º de operación (opcional)', 'Comprobante_Ref', '')}${campo('Nota (opcional)', 'Observaciones', '')}</div>`,
    pie: guardarPie('Guardar cobro'),
    enviar: (d, h) => guardar(h, 'registrarCobro', { ...d, URL_Comprobante: h.url }, 'Cobro registrado')
  });
}
function verCobro(id) {
  const c = D.cobros.find(x => x.ID_Cobro === id);
  if (!c) return;
  const dato = (k, v) => v ? `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>` : '';
  abrir({
    titulo: `Cobro de ${pesos(c.Importe_Cobrado)}`, corto: true,
    html: `<dl class="datos">${dato('Paciente', c.Paciente)}${dato('Fecha', fechaCorta(c.Fecha_Cobro))}${dato('Corresponde a', c.Periodo && may(nombreMes(c.Periodo.slice(0, 7))))}${dato('Medio', c.Medio_Pago)}${dato('N.º de operación', c.Comprobante_Ref)}${dato('Nota', c.Observaciones)}</dl>${c.URL_Comprobante ? `<a class="b ancho" href="${esc(c.URL_Comprobante)}" target="_blank" rel="noopener">${ic('external-link')}Ver comprobante</a>` : ''}`,
    pie: `${btn('borrarCobro', 'Borrar', 'trash-2', 'mal', `data-id="${esc(id)}"`)}${btn('cerrar', 'Cerrar', '', 'p')}`
  });
}

/* ---------- Contador ---------- */
function meses12() {
  return Array.from({ length: 12 }, (_, i) => moverMes(U.mes, -i)).map(m => {
    const f = D.facturas.filter(x => emitida(x) && String(x.Periodo || x.Fecha_Emision).startsWith(m));
    const c = D.cobros.filter(x => mesCobro(x) === m);
    return { m, f: suma(f, 'Subtotal'), nf: f.length, c: suma(c, 'Importe_Cobrado'), nc: c.length };
  });
}
function vContador() {
  const l = meses12(), m = monotributo(), tf = suma(l, 'f'), tc = suma(l, 'c');
  const cls = m.pct >= 100 ? 'mal' : (m.pct >= 80 ? 'aviso' : '');
  const fuera = m.movs.filter(x => x.fuera).length;
  return `<div class="barra">${mesSel()}${btn('csvContador', 'Descargar para el contador', 'download')}</div>
    <div class="sec"><h2>Monotributo</h2>${filtro('categoria', m.cat, D.topes.lista.map(t => [t[0], 'Categoría ' + t[0]]), 'Categoría actual').replace('<select', '<select style="width:auto;border-radius:999px;border-color:var(--linea);font-weight:600"')}</div>
    <div class="panel p">${m.abierta ? `<p class="nota-caja">${ic('calendar-clock')}<span>${m.abierta}</span></p>` : ''}
      <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><span>Facturado en 12 meses <b class="monto">${pesos(m.total)}</b></span><span class="suave">Tope ${pesos(m.tope)}</span></div>
      <div class="medidor ${cls}" role="img" aria-label="${m.pct} por ciento del tope usado"><i style="width:${Math.min(100, m.pct)}%"></i></div>
      <p>${m.margen < 0 ? `<b style="color:var(--mal)">Te pasaste por ${pesos(-m.margen)}.</b> ${m.sugerida ? `Te correspondería la categoría ${esc(m.sugerida)}.` : 'Superás la última categoría.'}` : `Usaste el ${String(m.pct).replace('.', ',')} %. Te quedan ${pesos(m.margen)}.`}</p>
      <p class="suave chico" style="margin:6px 0 14px">${D.topes.fecha ? `Topes de ARCA leídos el ${fechaCorta(D.topes.fecha)}.` : 'Topes de referencia: actualizalos desde ARCA.'} Consultá con tu contador antes de decidir.</p>
      <div class="fila-b">${btn('topes', 'Actualizar topes', 'refresh-cw')}${btn('comprobantes', fuera ? `Comprobantes (${fuera} sin contar)` : 'Elegir comprobantes', 'list-checks')}</div></div>
    <div class="sec"><h2>Últimos 12 meses</h2></div>
    <div class="panel corre"><table class="tabla"><thead><tr><th>Mes</th><th>Facturado</th><th>Cobrado</th><th>Diferencia</th></tr></thead><tbody>${l.map(x => `<tr><td>${mesCorto(x.m)}</td><td>${pesos(x.f)}</td><td>${pesos(x.c)}</td><td>${pesos(red(x.f - x.c)).replace('$\u00a0-', '−$\u00a0')}</td></tr>`).join('')}</tbody><tfoot><tr><td>Total</td><td>${pesos(tf)}</td><td>${pesos(tc)}</td><td>${pesos(red(tf - tc)).replace('$\u00a0-', '−$\u00a0')}</td></tr></tfoot></table></div>`;
}
function verComprobantes() {
  const m = monotributo();
  abrir({
    titulo: 'Qué cuenta para el monotributo',
    html: m.movs.length ? m.movs.map(({ f, mes, fuera }) => `<label class="check" style="border-top:1px solid var(--linea);padding:8px 0"><input type="checkbox" name="c" value="${esc(f.ID_Factura)}" ${fuera ? '' : 'checked'}><span style="flex:1">${esc(f.Paciente)}<br><span class="suave chico">${mesCorto(mes)}${f.Nro_Factura ? ' · ' + esc(f.Nro_Factura) : ''}</span></span><span class="monto">${pesos(f.Subtotal)}</span></label>`).join('') : vacio('No hay facturas emitidas en estos 12 meses.'),
    pie: m.movs.length ? guardarPie() : btn('cerrar', 'Cerrar'),
    enviar: (_, h) => {
      const vistos = [...h.dlg.querySelectorAll('[name=c]')];
      const otras = D.preferencias.excluidas.filter(id => !vistos.some(v => v.value === id));
      return guardar(h, 'guardarPreferencias', { excluidas: [...otras, ...vistos.filter(v => !v.checked).map(v => v.value)] }, 'Guardado');
    }
  });
}

/* ---------- Mensajes, cumpleaños, mails ---------- */
const PLANTILLAS = [['sesion', 'Recordar sesión'], ['deuda', 'Pedir pago'], ['orden', 'Pedir orden médica'], ['cambio', 'Cambio de horario'], ['libre', 'Libre']];
function plantilla(tipo, p, mes) {
  const n = p.Nombre;
  const t = Array.isArray(turnos) ? turnos.find(x => x.id === p.ID_Paciente && x.fecha >= hoy()) : null;
  if (tipo === 'sesion') return `Hola, ¿cómo estás? Te recuerdo la sesión de psicopedagogía de ${n} ${t ? `el ${diaLargo(t.fecha)} a las ${t.hora}` : 'el [día] a las [hora]'}. Avisame cualquier inconveniente. ¡Gracias!`;
  if (tipo === 'deuda') return `Hola, ¿cómo estás? Te escribo por las sesiones de psicopedagogía de ${n}. Queda un saldo ${mes ? `de ${nombreMes(mes)} ` : ''}de ${pesos(Math.max(0, saldo(p.ID_Paciente, mes)))}. Cuando puedas me pasás el comprobante. ¡Muchas gracias!`;
  if (tipo === 'orden') return `Hola, ¿cómo estás? Necesitamos la orden médica o autorización de ${p.Modalidad === 'Particular' ? 'la obra social' : entidadDe(p)} para las sesiones de ${n} de ${nombreMes(U.mes)}. ¡Gracias!`;
  if (tipo === 'cambio') return `Hola, ¿cómo estás? Te aviso por la sesión de ${n}: [contá el cambio]. Decime si te queda bien. ¡Gracias!`;
  return `Hola, ¿cómo estás? Te escribo por ${n}: `;
}
function vMensajes() {
  return `<div class="barra">${buscador('mensajes', 'Buscar paciente')}</div><p class="suave chico" style="margin:0 4px 10px">Elegí a quién escribirle. El mensaje se abre en WhatsApp y lo enviás vos.</p><div id="lista">${lMensajes()}</div>`;
}
function lMensajes() {
  const l = activos().filter(p => coincide(U.q.mensajes || '', nom(p)));
  return `<div class="panel">${l.map(p => fila('escribir', p.ID_Paciente, esc(nom(p)), p.Telefono_Tutor ? esc(p.Telefono_Tutor) : 'Sin teléfono cargado')).join('') || vacio('Ningún paciente coincide.')}</div>`;
}
VISTAS.mensajes.lista = lMensajes;

// Números argentinos: 54 9 + característica + número, sin 0 ni 15
function telWA(t) {
  let n = String(t || '').replace(/\D/g, '').replace(/^00/, '');
  if (/^\s*\+/.test(t) && !n.startsWith('54')) return n;
  n = n.replace(/^54/, '').replace(/^0/, '');
  if (n.length > 10) n = n.replace(/^9/, '').replace(/^0/, '');
  if (n.length === 12) { const m = n.match(/^(11|[2368]\d{2,3}?)15(\d{6,8})$/); if (m && (m[1] + m[2]).length === 10) n = m[1] + m[2]; }
  return n.length >= 8 ? '549' + n : '';
}
function abrirWA(tel, texto) { window.open(`https://wa.me/${tel}?text=${encodeURIComponent(texto)}`, '_blank', 'noopener'); }
function formWA(id, texto, tipo, mes) {
  const p = pac(id);
  const tel = telWA(p.Telefono_Tutor);
  abrir({
    titulo: p.Nombre, idPac: id, mesMsg: mes,
    html: `${tipo ? opciones('Mensaje', 'tipo', tipo, PLANTILLAS) + '<div style="height:12px"></div>' : ''}<div class="campos">${campo('Texto', 'texto', texto || plantilla(tipo, p, mes), { filas: 7 })}</div>${tel ? '' : `<p class="suave chico" style="margin-top:10px">No tiene un teléfono válido cargado. Vas a poder elegir el chat en WhatsApp.</p>`}`,
    pie: tel ? `${btn('waOtro', 'Elegir chat')}${btn('waTutor', 'Abrir WhatsApp', 'message-circle', 'p', `data-v="${tel}"`)}` : btn('waOtro', 'Abrir WhatsApp', 'message-circle', 'p'),
    alAbrir: dlg => dlg.addEventListener('change', e => { if (e.target.name === 'tipo') $('[name=texto]', dlg).value = plantilla(e.target.value, p, mes); })
  });
}
function vCumples() {
  const l = cumplesEn(366), sin = activos().filter(p => !cumple(p.Fecha_Nacimiento));
  return `<div class="panel">${l.map(filaCumple).join('') || vacio('Ningún paciente activo tiene la fecha de nacimiento cargada.')}</div>${sin.length ? `<div class="sec"><h2>Sin fecha de nacimiento</h2></div><div class="panel">${sin.map(p => fila('editarPaciente', p.ID_Paciente, esc(nom(p)), 'Completar')).join('')}</div>` : ''}`;
}
function vMails() {
  return `<div class="panel">${D.mails.slice().reverse().map(m => fila('verMail', m.ID_Mail, esc(m.Paciente), `${esc(m.Fecha_Hora)} · ${esc(m.Destinatario)}`, m.Estado_Envio === 'Enviado' ? '<span class="est ok">Enviado</span>' : '<span class="est mal">Falló</span>')).join('') || vacio('Todavía no enviaste mails desde la app.')}</div>`;
}

/* ---------- Ajustes ---------- */
let dispositivos = null;
let instalador = null;
const instalada = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const esIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const pasosIOS = `<ol><li>Tocá ${ic('share')} <b>Compartir</b> en Safari (puede estar dentro de <b>⋯</b>)</li><li>Elegí <b>Agregar a inicio</b></li><li>Abrí PsicoApp desde el ícono nuevo</li></ol>`;
function vAjustes() {
  if (!dispositivos) { dispositivos = 'cargando'; pedir('dispositivos').then(r => { dispositivos = r; }, e => { dispositivos = e.message; }).finally(() => { if (U.vista === 'ajustes') pintar(); }); }
  return `<div class="panel p"><p>Entraste como <b>${esc(D.usuario)}</b></p><p class="suave chico" style="margin-top:4px">Los datos quedan en tu planilla de Google. Este dispositivo no guarda fichas ni notas.</p></div>
    ${instalada() ? '' : `<div class="sec"><h2>Instalar en este dispositivo</h2></div><div class="panel p">${esIOS() ? pasosIOS.replace('<ol>', '<ol style="margin:0;padding-left:22px;display:grid;gap:8px">') : (instalador ? btn('instalar', 'Instalar PsicoApp', 'download', 'p') : '<p>En el menú del navegador, elegí <b>Instalar app</b> o <b>Agregar a la pantalla principal</b>.</p>')}</div>`}
    <div class="sec"><h2>Dispositivos vinculados</h2>${btn('codigo', 'Vincular otro', 'plus')}</div>
    <div class="panel">${Array.isArray(dispositivos) ? dispositivos.map(d => `<div class="fila">${ic(/iPhone|Android/.test(d.nombre) ? 'smartphone' : 'monitor')}<span class="t"><b>${esc(d.nombre)}${d.actual ? ' (este)' : ''}</b><span>${esc(d.email)} · último uso ${fechaCorta(d.uso)}</span></span><button class="b mal" data-a="desvincular" data-id="${d.actual ? 'actual' : esc(d.id)}">Desvincular</button></div>`).join('') : vacio(dispositivos === 'cargando' ? 'Buscando dispositivos…' : esc(dispositivos))}</div>
    <p class="suave chico" style="text-align:center">PsicoApp 6.0</p>`;
}

/* ==================== 7. ARCHIVOS ==================== */
const nombreArchivo = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_');

// En el celular abre "Compartir" (permite guardar en Archivos); en la computadora descarga
async function entregar(nombre, tipo, contenido) {
  const blob = new Blob(['\ufeff', contenido], { type: tipo + ';charset=utf-8' });
  const file = new File([blob], nombreArchivo(nombre), { type: tipo });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
async function copiar(texto, aviso = 'Texto copiado') {
  try { await navigator.clipboard.writeText(texto); avisar(aviso); } catch { avisar('No se pudo copiar. Mantené apretado el texto para copiarlo.'); }
}
// Separado por ";" y con coma decimal: así lo abre bien un Excel en español
const csv = filas => filas.map(f => f.map(v => typeof v === 'number' ? v.toFixed(2).replace('.', ',') : `"${String(v ?? '').replace(/^([=+@-])/, "'$1").replace(/"/g, '""')}"`).join(';')).join('\r\n');

function word(titulo, fs) {
  return `<html xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>body{font:11pt Calibri,Arial,sans-serif;color:#17323A}h1{font-size:16pt;color:#0F4F61}h2{font-size:12pt;margin:18pt 0 2pt}p{margin:0 0 4pt}.s{color:#536B70;font-size:10pt}</style></head><body><h1>${esc(titulo)}</h1>${fs.map(f => `<h2>${esc(nom(f.p))}</h2><p class="s">${esc(entidadDe(f.p))} · DNI ${esc(f.p.DNI || 'S/D')}</p>${f.texto.split('\n').map(x => `<p>${esc(x)}</p>`).join('')}`).join('')}</body></html>`;
}
const textoTodas = fs => fs.map(f => `${entidadDe(f.p)}\n${f.texto}`).join('\n\n----------------\n\n');

// Las fotos se achican antes de subir: más rápido con datos móviles y evita el formato HEIC del iPhone
async function prepararArchivo(file) {
  const base64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error('No se pudo leer el archivo.')); r.readAsDataURL(blob); });
  if (file.type === 'application/pdf') {
    if (file.size > 15e6) throw new Error('El PDF es muy pesado (máximo 15 MB).');
    return { base64: await base64(file), tipo: file.type };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => { throw new Error('No se pudo abrir la foto. Probá con una captura de pantalla o un PDF.'); });
    const k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    const x = c.getContext('2d');
    x.fillStyle = '#fff';
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    return { base64: c.toDataURL('image/jpeg', 0.86), tipo: 'image/jpeg' };
  } finally { URL.revokeObjectURL(url); }
}

async function alElegirArchivo(input) {
  const file = input.files[0];
  const h = hojas[hojas.length - 1];
  input.value = '';
  if (!file || !h) return;
  if (input.dataset.archivo === 'factura') {
    avisar('Subiendo la factura…');
    await ocupar(h, async () => {
      const a = await prepararArchivo(file);
      const r = await pedir('subirArchivo', { ...a, uso: 'factura', periodo: h.mes, idPaciente: h.clave.split('|')[0] });
      const d = leerForm(h.dlg);
      await pedir('guardarFactura', { ID_Paciente: h.clave.split('|')[0], Periodo: h.mes, Texto: d.Texto, nro: d.nro, url: r.url, emitida: true }, idOp());
      h.sucia = false; h.ocupada = false;
      pintar();
      avisar('Archivo guardado. Quedó facturada');
    });
    return;
  }
  const lect = $('.js-lect', h.dlg);
  lect.textContent = 'Leyendo el comprobante…';
  h.sucia = true;
  await ocupar(h, async () => {
    try {
      const r = await pedir('subirArchivo', { ...await prepararArchivo(file), uso: 'comprobante', idPaciente: leerForm(h.dlg).ID_Paciente });
      h.url = r.url;
      const puso = [];
      const poner = (n, v, t) => { if (v) { $(`[name=${n}]`, h.dlg).value = v; puso.push(t); } };
      poner('Importe_Cobrado', r.importe ? paraCampo(r.importe) : '', 'importe');
      poner('Fecha_Cobro', r.fecha, 'fecha');
      poner('Comprobante_Ref', r.ref, 'n.º de operación');
      if (r.pacienteId && !$('[name=ID_Paciente]', h.dlg).value) poner('ID_Paciente', r.pacienteId, 'paciente');
      lect.textContent = puso.length ? `Guardado. Completé ${puso.join(', ')}: revisalo.` : 'Guardado. No pude leer los datos: completalos a mano.';
    } catch (e) { lect.textContent = 'No se subió. Podés probar de nuevo o guardar sin comprobante.'; throw e; }
  });
}

/* ==================== 8. ACCIONES ==================== */
const arriba = () => hojas[hojas.length - 1];
const A = {
  cerrar: () => cerrar(),
  confirmarSi: () => arriba().si(),
  ir: async b => { await cerrarTodas(); ir(b.dataset.v); },
  irFacturas: b => { const n = facturasDe(U.mes).filter(f => b.dataset.v === 'revisar' ? ['revisar', 'sinvalor'].includes(f.estado) : f.estado === b.dataset.v).length; U.facVer = n ? b.dataset.v : 'todas'; U.facEntidad = ''; ir('facturas'); },
  irDeudas: b => { U.deuda = b.dataset.v; ir('cobros'); },
  actualizar: () => actualizar(),
  mes: b => { U.mes = moverMes(U.mes, Number(b.dataset.v)); pintar(); },
  seg: b => { U[b.dataset.k] = b.dataset.v; pintar(); },
  mas: () => abrir({ titulo: 'Más', html: `<div class="panel" style="margin:0">${Object.keys(VISTAS).filter(k => !PRINCIPALES.includes(k)).map(k => `<button type="button" class="fila" data-a="ir" data-v="${k}">${ic(VISTAS[k].i)}<span class="t"><b>${k === 'entidades' ? 'Obras sociales y valores' : VISTAS[k].t}</b></span>${ic('chevron-right')}</button>`).join('')}</div>` }),
  reintentarTurnos: () => { turnos = null; pintar(); cargarTurnos(); },
  reintentar: () => iniciar(),

  ficha: b => verFicha(b.dataset.id),
  verTodo: () => { arriba().todo = true; arriba().redibujar(); },
  nuevoPaciente: () => formPaciente(),
  editarPaciente: b => formPaciente(b.dataset.id),
  async estadoPaciente(b) {
    const p = pac(b.dataset.id), baja = p.Estado !== 'Baja', h = arriba();
    if (baja && !await confirmar(`¿Dar de baja a ${nom(p)}?`, 'Conserva todo su historial y podés reactivarlo cuando quieras.', 'Dar de baja', true)) return;
    await ocupar(h, async () => { await pedir('cambiarEstadoPaciente', { id: p.ID_Paciente, estado: baja ? 'Baja' : 'Activo' }, idOp()); h.ocupada = false; pintar(); avisar(baja ? 'Paciente dado de baja' : 'Paciente reactivado'); });
  },

  nuevaEntidad: () => formEntidad(),
  entidad: b => verEntidad(b.dataset.id),
  editarEntidad: b => formEntidad(b.dataset.id),
  entidadRapida: b => {
    const dlg = arriba().dlg;
    formEntidad('', b.dataset.v, (nombre, tipo) => {
      const s = $(`[name=${tipo === 'Instituto' ? 'Instituto_Nombre' : 'Obra_Social'}]`, dlg);
      s.add(new Option(nombre, nombre, true, true));
      avisar(`${nombre} quedó elegida`);
    });
  },
  nuevoArancel: b => formArancel(b.dataset.v),

  nuevaSesion: b => formSesion('', b.dataset.id),
  verSesion: b => formSesion(b.dataset.id),
  variasFechas: () => formVarias(),
  mesCal: b => { const h = arriba(); h.mes = moverMes(h.mes, Number(b.dataset.v)); h.cal(); },
  dia: b => { const h = arriba(), f = b.dataset.v; h.sel.has(f) ? h.sel.delete(f) : h.sel.add(f); h.sucia = h.sel.size > 0; h.cal(); $(`[data-v="${f}"]`, h.dlg).focus(); },
  async borrarSesion() {
    const h = arriba(), s = D.sesiones.find(x => x.ID_Sesion === h.idSesion);
    if (!await confirmar('¿Borrar esta sesión?', `${nom(pac(s.ID_Paciente))}, ${diaLargo(s.Fecha)}.${s.Evolucion_Notas ? ' También se borra la nota.' : ''}${s.Estado_Facturacion === 'Facturada' ? ' Ya está facturada: la factura y las sesiones no van a coincidir.' : ''} No se puede deshacer.`, 'Borrar', true)) return;
    await ocupar(h, () => guardar(h, 'borrarSesion', h.idSesion, 'Sesión borrada'));
  },
  agendar: () => formTurnos(),
  async asistencia(b) {
    const t = turnos[b.dataset.i], grupo = b.closest('.fila-b');
    grupo.querySelectorAll('button').forEach(x => { x.disabled = true; });
    b.textContent = 'Guardando…';
    t.op = t.op || idOp(); // si falla la señal y se toca de nuevo, no se duplica
    try { await pedir('guardarSesion', { ID_Paciente: t.id, Fecha: t.fecha, Estado_Asistencia: b.dataset.v }, t.op + b.dataset.v.length); avisar('Asistencia guardada'); } catch (e) { avisar(e.message); }
    pintar();
  },
  menuTurno: b => {
    const t = turnos[b.dataset.i], p = pac(t.id);
    abrir({ titulo: `${nom(p)}, ${t.hora}`, corto: true, turno: t, html: `<p class="suave" style="margin-bottom:12px">${may(diaLargo(t.fecha))}</p><div style="display:grid;gap:8px">${btn('recordarTurno', 'Recordar por WhatsApp', 'message-circle')}${t.fecha <= hoy() ? btn('sesionTurno', 'Cargar sesión con nota', 'pencil') : ''}${btn('ficha', 'Ver ficha', 'user', '', `data-id="${esc(t.id)}"`)}${btn('cancelarTurno', t.serie ? 'Cancelar solo este día' : 'Cancelar el turno', 'calendar-x', 'mal')}</div>` });
  },
  recordarTurno: async () => { const t = arriba().turno; await cerrar(true); formWA(t.id, `Hola, ¿cómo estás? Te recuerdo la sesión de psicopedagogía de ${pac(t.id).Nombre} ${t.fecha === hoy() ? 'hoy' : 'el ' + diaLargo(t.fecha)} a las ${t.hora}. ¿Me confirmás si pueden venir? ¡Gracias!`); },
  sesionTurno: async () => { const t = arriba().turno; await cerrar(true); formSesion('', t.id, { Fecha: t.fecha }); },
  async cancelarTurno() {
    const h = arriba(), t = h.turno;
    if (!await confirmar('¿Cancelar este turno?', `Se borra del calendario el turno del ${diaLargo(t.fecha)} a las ${t.hora}.`, 'Cancelar turno', true)) return;
    await ocupar(h, async () => { await guardar(h, 'cancelarTurno', t, 'Turno cancelado'); cargarTurnos(); });
  },

  factura: b => verFactura(b.dataset.id),
  facOk: () => guardarFac(arriba(), { ok: true }, 'Texto revisado'),
  facDesmarcar: () => guardarFac(arriba(), { ok: false }, 'Quedó por revisar'),
  facEmitir: () => guardarFac(arriba(), { ok: true, emitida: true }, 'Marcada como facturada'),
  facGuardar: () => guardarFac(arriba(), {}, 'Cambios guardados'),
  ajustarFactura: async () => { const h = arriba(), f = buscarFactura(h.clave); if (await confirmar('¿Corregir el importe?', 'Cambia lo registrado acá. La factura emitida en ARCA no se modifica: puede hacer falta una nota de crédito.', 'Corregir')) guardarFac(h, { actualizarImporte: true, Texto: textoFactura(f.p, h.mes, f.calc.cant, f.calc.valor, f.calc.subtotal) }, 'Importe corregido'); },
  anularFactura: async () => { const h = arriba(); if (await confirmar('¿Volver a borrador?', 'Se quita el número y las sesiones vuelven a estar pendientes. En ARCA no cambia nada.', 'Volver a borrador', true)) guardarFac(h, { emitida: false, ok: false, nro: '' }, 'Volvió a borrador'); },
  facCopiar: () => copiar(leerForm(arriba().dlg).Texto),
  facWA: () => formWA(arriba().clave.split('|')[0], leerForm(arriba().dlg).Texto),
  facMail: () => formMail(arriba()),
  facWord: () => { const h = arriba(), f = buscarFactura(h.clave); entregar(`Factura_${nom(f.p)}_${h.mes}.doc`, 'application/msword', word(`Facturación ${nombreMes(h.mes)}`, [{ ...f, texto: leerForm(h.dlg).Texto }])); },
  facTxt: () => { const h = arriba(); entregar(`Factura_${nom(buscarFactura(h.clave).p)}_${h.mes}.txt`, 'text/plain', leerForm(h.dlg).Texto); },
  compartirTodo: () => {
    const fs = facturasFiltradas().filter(f => f.ver.valor > 0), sin = facturasFiltradas().length - fs.length;
    abrir({ titulo: 'Compartir todo', corto: true, html: `<p class="suave" style="margin-bottom:14px">${plural(fs.length, 'texto', 'textos')} de ${nombreMes(U.mes)}.${sin ? ` ${plural(sin, 'paciente queda afuera', 'pacientes quedan afuera')} porque falta el valor.` : ''}</p><div style="display:grid;gap:8px">${btn('todoWA', 'WhatsApp', 'message-circle')}${btn('todoWord', 'Word', 'download')}${btn('todoCopiar', 'Copiar', 'copy')}</div>` });
  },
  todoWA: () => {
    const t = `*FACTURACIÓN ${nombreMes(U.mes).toUpperCase()}*\n\n${textoTodas(facturasFiltradas().filter(f => f.ver.valor > 0))}`;
    if (encodeURIComponent(t).length > 7000) return copiar(t, 'Es muy largo para el enlace: quedó copiado. Pegalo en WhatsApp.');
    abrirWA('', t);
  },
  todoWord: () => entregar(`Facturacion_${U.mes}.doc`, 'application/msword', word(`Facturación Psicopedagogía, ${nombreMes(U.mes)}`, facturasFiltradas().filter(f => f.ver.valor > 0))),
  todoCopiar: () => copiar(textoTodas(facturasFiltradas().filter(f => f.ver.valor > 0)), 'Textos copiados'),

  nuevoCobro: b => formCobro(b.dataset.id, b.dataset.v),
  verCobro: b => verCobro(b.dataset.id),
  async borrarCobro(b) { const h = arriba(); if (await confirmar('¿Borrar este cobro?', 'La deuda del paciente vuelve a aparecer. No se puede deshacer.', 'Borrar', true)) await ocupar(h, () => guardar(h, 'borrarCobro', b.dataset.id, 'Cobro borrado')); },
  csvCobros: () => entregar(`Cobros_${U.mes}.csv`, 'text/csv', csv([['Fecha', 'Corresponde a', 'Paciente', 'Obra social', 'Importe', 'Medio', 'Operación', 'Comprobante'], ...D.cobros.filter(c => mesCobro(c) === U.mes).map(c => [fechaCorta(c.Fecha_Cobro), c.Periodo, c.Paciente, c.Obra_Social, num(c.Importe_Cobrado), c.Medio_Pago, c.Comprobante_Ref, c.URL_Comprobante])])),

  csvContador: () => entregar(`Contador_${U.mes}.csv`, 'text/csv', csv([['Corte', nombreMes(U.mes), 'Categoría', D.preferencias.categoria], [], ['Mes', 'Facturas', 'Facturado', 'Cobros', 'Cobrado', 'Diferencia'], ...meses12().reverse().map(x => [x.m, String(x.nf), x.f, String(x.nc), x.c, red(x.f - x.c)])])),
  comprobantes: () => verComprobantes(),
  async topes(b) { b.disabled = true; b.lastChild.textContent = 'Leyendo ARCA…'; try { await pedir('actualizarTopes', null, idOp()); avisar('Topes actualizados'); } catch (e) { avisar(e.message); } pintar(); },

  escribir: b => formWA(b.dataset.id, '', saldo(b.dataset.id) > 0.01 && U.vista === 'cobros' ? 'deuda' : 'sesion'),
  reclamar: b => formWA(b.dataset.id, '', 'deuda', b.dataset.v || ''),
  saludar: b => formWA(b.dataset.id, `¡Muy feliz cumpleaños, ${pac(b.dataset.id).Nombre}! Que pases un hermoso día.`),
  waTutor: b => { abrirWA(b.dataset.v, $('[name=texto]', arriba().dlg).value); cerrar(true); },
  waOtro: () => { abrirWA('', $('[name=texto]', arriba().dlg).value); cerrar(true); },
  verMail: b => { const m = D.mails.find(x => x.ID_Mail === b.dataset.id); abrir({ titulo: m.Paciente, html: `<dl class="datos"><div class="todo"><dt>Para</dt><dd>${esc(m.Destinatario)}</dd></div><div class="todo"><dt>Asunto</dt><dd>${esc(m.Asunto)}</dd></div><div class="todo"><dt>Mensaje</dt><dd>${esc(m.Cuerpo_Texto)}</dd></div>${m.Detalle_Error ? `<div class="todo"><dt>Error</dt><dd>${esc(m.Detalle_Error)}</dd></div>` : ''}</dl>` }); },

  async codigo(b) {
    b.disabled = true;
    try { const r = await pedir('codigo'); abrir({ titulo: 'Vincular otro dispositivo', corto: true, html: `<p style="font-size:38px;font-weight:750;letter-spacing:.08em;text-align:center;margin:6px 0">${esc(r.codigo)}</p><p class="suave" style="text-align:center">Abrí la app en el otro dispositivo y escribí este código. Sirve una vez y vence en ${r.minutos} minutos.</p>`, pie: btn('cerrar', 'Listo', '', 'p') }); } catch (e) { avisar(e.message); }
    b.disabled = false;
  },
  async desvincular(b) {
    const yo = b.dataset.id === 'actual';
    if (!await confirmar(yo ? '¿Desvincular este dispositivo?' : '¿Desvincular ese dispositivo?', 'Para volver a entrar va a necesitar un código nuevo.', 'Desvincular', true)) return;
    try { dispositivos = await pedir('desvincular', b.dataset.id); if (yo) { dispositivos = null; return salir(); } avisar('Dispositivo desvinculado'); } catch (e) { avisar(e.message); }
    pintar();
  },
  async instalar() { if (!instalador) return; instalador.prompt(); await instalador.userChoice; instalador = null; D ? pintar() : pintarEntrada(); },
  sinInstalar: () => { U.sinInstalar = true; pintarEntrada(); }
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (!b || b.disabled || arriba()?.ocupada) return;
  A[b.dataset.a]?.(b);
});
document.addEventListener('input', e => {
  const k = e.target.dataset?.q;
  if (!k) return;
  U.q[k] = e.target.value;
  if (k === 'cobros') pintar(); else pintarLista();
});
document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset?.archivo) return alElegirArchivo(t);
  if (!t.dataset?.f) return;
  if (t.dataset.f === 'categoria') {
    try { await pedir('guardarPreferencias', { categoria: t.value }, idOp()); avisar('Categoría guardada'); } catch (err) { avisar(err.message); }
  } else U[t.dataset.f] = t.value;
  pintar();
});
window.addEventListener('popstate', async () => {
  if (volviendo) { const ok = volviendo; volviendo = null; return ok(); }
  const h = arriba();
  if (h) { // botón "atrás" del teléfono: cierra la hoja, no la pantalla
    if (h.ocupada || h.sucia) { history.pushState({ hoja: hojas.length }, ''); if (!h.ocupada) cerrar(); return; }
    return quitarHoja(h);
  }
  U.vista = VISTAS[location.hash.slice(1)] ? location.hash.slice(1) : 'inicio';
  pintar();
});
// La señal suele tardar un instante en servir de verdad después de volver
window.addEventListener('online', () => setTimeout(() => D ? actualizar(true) : (token && iniciar()), 1200));
window.addEventListener('offline', () => pintar());
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); instalador = e; if (!token) pintarEntrada(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && D && !hojas.length && Date.now() - leidoEl > 180000) actualizar(true); });

/* ==================== 9. ENTRADA ==================== */
function pintarEntrada(mensaje) {
  const previo = $('.codigo')?.value || '';
  const guiar = esIOS() && !instalada() && !U.sinInstalar;
  document.title = 'PsicoApp';
  $('#raiz').innerHTML = `<div class="entrada"><div><img src="logo.png" alt=""><h1>PsicoApp</h1>${guiar
    ? `<p>Primero agregala a la pantalla de inicio:</p>${pasosIOS}<button class="b liso" data-a="sinInstalar">Usarla sin instalar</button>`
    : `<p>${esc(mensaje || 'Escribí el código para vincular este dispositivo.')}</p><form id="vincular"><input class="codigo" name="codigo" aria-label="Código" placeholder="XXXX-XXXX" maxlength="9" autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" required value="${esc(previo)}"><p class="error" role="alert" hidden></p><button class="b p ancho">Entrar</button></form>${instalador && !instalada() ? btn('instalar', 'Instalar en este dispositivo', 'download') : ''}<p class="suave chico">Pedilo en la planilla, en el menú <b>PsicoApp → Vincular un dispositivo</b>, o en los Ajustes de un dispositivo que ya entró.</p>`}</div></div>`;
}
function nombreDispositivo() {
  const u = navigator.userAgent;
  const que = /iPhone/.test(u) ? 'iPhone' : (esIOS() ? 'iPad' : (/Android/.test(u) ? 'Android' : (/Windows/.test(u) ? 'Windows' : (/Mac/.test(u) ? 'Mac' : 'Computadora'))));
  return que + (instalada() ? '' : ' (navegador)');
}
document.addEventListener('input', e => {
  if (!e.target.classList.contains('codigo')) return;
  const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  e.target.value = v.length > 4 ? v.slice(0, 4) + '-' + v.slice(4) : v;
});
document.addEventListener('submit', async e => {
  if (e.target.id !== 'vincular') return;
  e.preventDefault();
  const b = $('button', e.target), err = $('.error', e.target);
  b.disabled = true; b.textContent = 'Entrando…'; err.hidden = true;
  try {
    const r = await pedir('vincular', { codigo: e.target.codigo.value, nombre: nombreDispositivo() });
    token = r.token;
    guardado.poner('token', token);
    dispositivos = null;
    navigator.storage?.persist?.();
    iniciar();
  } catch (x) { err.textContent = x.message; err.hidden = false; b.disabled = false; b.textContent = 'Entrar'; }
});

function pintarSinDatos(mensaje) {
  $('#raiz').innerHTML = `<div class="entrada"><div><img src="logo.png" alt=""><h1>PsicoApp</h1>${mensaje ? `<p role="alert">${esc(mensaje)}</p><button class="b p" data-a="reintentar">Reintentar</button>` : '<p>Cargando tus datos…</p>'}</div></div>`;
}
function iniciar() {
  if (!token) return pintarEntrada();
  U.vista = VISTAS[location.hash.slice(1)] ? location.hash.slice(1) : 'inicio';
  pintarSinDatos();
  actualizar(true);
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
iniciar();
