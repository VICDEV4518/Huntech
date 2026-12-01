const USERS = {
  tecnico: { password: 'tecnico123', label: 'Técnico', canConfigure: false },
  administrador: { password: 'admin123', label: 'Administrador', canConfigure: true }
};

let currentUser = null;
let sheetUrl = localStorage.getItem('huntech-sheet-url') || '';
let currentFolio = null;
let currentTicketData = null;
let deliveryFilter = 'pendientes';
let deliveryResults = [];
const PENDING_CREATE_KEY = 'huntech-pending-create';
const SHEET_API_VERSION = 2;

const $ = (id) => document.getElementById(id);
const fmt = (n) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n);
function escapeHtml(value) { const div = document.createElement('div'); div.textContent = value || ''; return div.innerHTML; }

function init() {
  $('loginForm').addEventListener('submit', login);
  $('logoutButton').addEventListener('click', logout);
  $('passwordToggle').addEventListener('click', togglePassword);
  document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => cambiarTab(tab.dataset.tab)));
  $('saveUrlButton').addEventListener('click', guardarUrl);
  $('testUrlButton').addEventListener('click', probarConexion);
  $('checkPendingCreateButton').addEventListener('click', verificarEnvioPendiente);
  $('addConceptButton').addEventListener('click', () => agregarConcepto());
  $('addPartButton').addEventListener('click', () => agregarPieza());
  $('r-contenido').addEventListener('change', actualizarCamposTicket);
  $('r-monto-piezas').addEventListener('input', actualizarTotal);
  $('clearFormButton').addEventListener('click', limpiarFormulario);
  $('ticketForm').addEventListener('submit', (event) => {
    event.preventDefault();
    if ($('btnCrear').dataset.mode === 'edit') {
      guardarCambiosTicket();
    } else {
      crearTicket();
    }
  });
  $('searchButton').addEventListener('click', () => buscarTicket('e'));
  document.querySelectorAll('[data-delivery-filter]').forEach((button) => button.addEventListener('click', () => {
    deliveryFilter = button.dataset.deliveryFilter;
    document.querySelectorAll('[data-delivery-filter]').forEach((item) => item.classList.toggle('active', item === button));
    void buscarTicket('e');
  }));
  const savedUser = sessionStorage.getItem('huntech-user');
  if (savedUser && USERS[savedUser]) showApp(savedUser);
  agregarConcepto();
  agregarPieza();
  actualizarCamposTicket();
  actualizarAvisoEnvioPendiente();
}

function login(event) {
  event.preventDefault();
  const username = $('loginUser').value.trim().toLowerCase();
  const user = USERS[username];
  if (!user || user.password !== $('loginPassword').value) {
    $('loginError').hidden = false;
    $('loginForm').classList.remove('is-error');
    void $('loginForm').offsetWidth;
    $('loginForm').classList.add('is-error');
    return;
  }
  sessionStorage.setItem('huntech-user', username);
  $('loginError').hidden = true;
  showApp(username);
}

function togglePassword() {
  const input = $('loginPassword');
  const visible = input.type === 'text';
  input.type = visible ? 'password' : 'text';
  $('passwordToggle').textContent = visible ? 'Mostrar' : 'Ocultar';
  $('passwordToggle').setAttribute('aria-label', visible ? 'Mostrar contraseña' : 'Ocultar contraseña');
}

function showApp(username) {
  currentUser = username;
  $('loginPanel').hidden = true;
  $('appShell').hidden = false;
  $('userBadge').textContent = USERS[username].label;
  $('configBox').hidden = false;
  initConfig();
}

function logout() {
  sessionStorage.removeItem('huntech-user');
  currentUser = null;
  $('appShell').hidden = true;
  $('loginPanel').hidden = false;
  $('loginForm').reset();
}

function initConfig() {
  $('sheetUrl').value = sheetUrl;
  updateConfigStatus();
}

function updateConfigStatus() {
  $('configStatus').textContent = sheetUrl ? 'Conectado a Google Sheets.' : 'Configura Google Sheets para guardar los tickets.';
  $('configBox').classList.toggle('connected', Boolean(sheetUrl));
}

function getSheetUrl() {
  const value = sheetUrl.trim();
  if (!value) throw new Error('Primero pega la URL de la aplicación web de Apps Script.');
  const url = new URL(value);
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[^/]+\/exec$/.test(url.origin + url.pathname.replace(/\/$/, ''))) {
    throw new Error('La URL debe ser la aplicación web de Apps Script y terminar en /exec.');
  }
  return url.origin + url.pathname.replace(/\/$/, '');
}

function guardarUrl() {
  sheetUrl = $('sheetUrl').value.trim();
  localStorage.setItem('huntech-sheet-url', sheetUrl);
  updateConfigStatus();
}

async function probarConexion() {
  const button = $('testUrlButton');
  button.disabled = true;
  button.textContent = 'Probando...';
  try {
    validarVersionSheet(await callSheet({}));
    $('configStatus').textContent = 'Conexión correcta con Google Sheets.';
    $('configBox').classList.add('connected');
  } catch (error) {
    $('configStatus').textContent = error.message;
    $('configBox').classList.remove('connected');
  } finally {
    button.disabled = false;
    button.textContent = 'Probar conexión';
  }
}

function validarVersionSheet(result) {
  if (Number(result.version) !== SHEET_API_VERSION || result.schemaReady !== true) {
    throw new Error('Actualiza el código de Apps Script y agrega las columnas S:U para guardar el detalle de piezas.');
  }
}

function cambiarTab(name) {
  document.querySelectorAll('.tab').forEach((tab) => tab.classList.toggle('active', tab.dataset.tab === name));
  document.querySelectorAll('.tab-content').forEach((tab) => {
    tab.hidden = !tab.id.endsWith(name);
    tab.classList.toggle('active', tab.id.endsWith(name));
  });

  if (name === 'entregar' && sheetUrl) {
    void buscarTicket('e');
  }
}

function callSheet(payload) {
  return new Promise((resolve, reject) => {
    let endpoint;
    try {
      endpoint = getSheetUrl();
    } catch (error) {
      reject(error);
      return;
    }
    const callbackName = `huntechCallback${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const query = Object.keys(payload).map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(payload[key])}`).join('&');
    const script = document.createElement('script');
    const cleanup = () => { delete window[callbackName]; script.remove(); };
    const timeout = setTimeout(() => { cleanup(); reject(new Error('No hubo respuesta de Google Sheets. Verifica la URL y el despliegue.')); }, 10000);
    window[callbackName] = (result) => { clearTimeout(timeout); cleanup(); resolve(result); };
    script.onerror = () => { clearTimeout(timeout); cleanup(); reject(new Error('No se pudo conectar con Google Sheets. Verifica que la URL termine en /exec, que el acceso sea "Cualquier usuario" y que la implementación esté actualizada.')); };
    script.src = `${endpoint}?${query}${query ? '&' : ''}callback=${callbackName}`;
    document.head.appendChild(script);
  });
}

function crearIdSolicitud() {
  if (!window.crypto || !window.crypto.getRandomValues) {
    throw new Error('Este navegador no permite generar un identificador seguro para el envío.');
  }
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function calcularHuellaSolicitud(data) {
  if (!window.crypto || !window.crypto.subtle || typeof TextEncoder === 'undefined') {
    throw new Error('Este navegador no permite proteger el reintento. Abre la página con HTTPS y usa un navegador actualizado.');
  }

  const contenido = JSON.stringify([
    data.cliente, data.telefono, data.tipoTicket, data.tipo, data.marca, data.modelo,
    data.enciende, data.falla, data.conceptosText, data.piezasText,
    Number(data.montoPiezas), Number(data.monto), Number(data.anticipo)
  ]);
  const bytes = new TextEncoder().encode(contenido);
  const digest = await window.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function leerEnvioPendiente() {
  const stored = localStorage.getItem(PENDING_CREATE_KEY);
  if (!stored) return null;

  let pending;
  try {
    pending = JSON.parse(stored);
  } catch (error) {
    throw new Error('No se pudo leer el envío pendiente guardado en este navegador. Verifica la Sheet antes de iniciar otro ticket.');
  }

  if (!pending || !/^[0-9a-f]{32}$/.test(pending.requestId || '') || !/^[0-9a-f]{64}$/.test(pending.requestHash || '')) {
    throw new Error('El envío pendiente guardado en este navegador está incompleto. Verifica la Sheet antes de iniciar otro ticket.');
  }
  return pending;
}

function mostrarAvisoEnvioPendiente(message, pending) {
  const notice = $('pendingCreateNotice');
  const checkButton = $('checkPendingCreateButton');
  notice.textContent = message;
  notice.hidden = !message;
  checkButton.hidden = !pending;
}

function actualizarAvisoEnvioPendiente() {
  try {
    const pending = leerEnvioPendiente();
    mostrarAvisoEnvioPendiente(
      pending
        ? 'Hay un intento de guardado sin confirmar. Reingresa exactamente los mismos datos o verifica su estado antes de continuar con otro ticket.'
        : '',
      Boolean(pending)
    );
  } catch (error) {
    mostrarAvisoEnvioPendiente(error.message, false);
  }
}

async function verificarEnvioPendiente() {
  const button = $('checkPendingCreateButton');
  let pending;
  try {
    pending = leerEnvioPendiente();
    if (!pending) {
      actualizarAvisoEnvioPendiente();
      return;
    }

    button.disabled = true;
    button.textContent = 'Verificando...';
    const result = await callSheet({
      action: 'checkCreate',
      requestId: pending.requestId,
      requestHash: pending.requestHash
    });
    if (!result.success) throw new Error(result.error || 'No se pudo verificar el envío pendiente');

    localStorage.removeItem(PENDING_CREATE_KEY);
    if (result.exists) {
      mostrarAvisoEnvioPendiente(`El envío ya está guardado con el folio ${result.folio}.`, false);
    } else {
      mostrarAvisoEnvioPendiente('No se encontró una fila para ese envío. Se liberó el intento pendiente y puedes continuar.', false);
    }
  } catch (error) {
    mostrarAvisoEnvioPendiente(`No se pudo resolver el envío pendiente; se conserva el bloqueo. ${error.message}`, true);
  } finally {
    button.disabled = false;
    button.textContent = 'Verificar estado del envío';
  }
}

function agregarConcepto(desc = '', monto = '') {
  const row = document.createElement('div');
  row.className = 'concepto-row';
  row.innerHTML = `<input type="text" class="concepto-desc" placeholder="Ej: Diagnóstico" value="${escapeHtml(desc)}"><input type="number" min="0" step="0.01" class="concepto-monto" placeholder="0.00" value="${monto}" aria-label="Monto del concepto"><button type="button" class="remove-btn" aria-label="Quitar concepto">×</button>`;
  row.querySelector('.concepto-monto').addEventListener('input', actualizarTotal);
  row.querySelector('.remove-btn').addEventListener('click', () => { row.remove(); actualizarTotal(); });
  $('conceptosList').appendChild(row);
  actualizarTotal();
}

function agregarPieza(desc = '', modelo = '') {
  const row = document.createElement('div');
  row.className = 'pieza-row';
  row.innerHTML = `<input type="text" class="pieza-desc" placeholder="Ej: Cargador" value="${escapeHtml(desc)}" aria-label="Pieza o accesorio"><input type="text" class="pieza-modelo" placeholder="Modelo (opcional)" value="${escapeHtml(modelo)}" aria-label="Modelo de la pieza"><button type="button" class="remove-btn" aria-label="Quitar pieza">×</button>`;
  row.querySelector('.remove-btn').addEventListener('click', () => { row.remove(); actualizarTotal(); });
  $('piezasList').appendChild(row);
}

function getPiezas() {
  return [...document.querySelectorAll('.pieza-row')].map((row) => ({
    desc: row.querySelector('.pieza-desc').value.trim(),
    modelo: row.querySelector('.pieza-modelo').value.trim()
  })).filter((item) => item.desc);
}

function getConceptos() {
  return [...document.querySelectorAll('.concepto-row')].map((row) => ({
    desc: row.querySelector('.concepto-desc').value.trim(),
    monto: parseFloat(row.querySelector('.concepto-monto').value) || 0
  })).filter((item) => item.desc && item.monto > 0);
}

function actualizarTotal() {
  const tipoTicket = $('r-contenido').value;
  const conceptosTotal = tipoTicket === 'piezas' ? 0 : getConceptos().reduce((total, item) => total + item.monto, 0);
  const piezasTotal = tipoTicket === 'equipo' ? 0 : parseFloat($('r-monto-piezas').value) || 0;
  $('montoTotalDisplay').textContent = fmt(conceptosTotal + piezasTotal);
}

function actualizarCamposTicket() {
  const contenido = $('r-contenido').value;
  const incluyeEquipo = contenido !== 'piezas';
  const incluyePiezas = contenido !== 'equipo';
  $('equipmentFields').hidden = !incluyeEquipo;
  $('serviceFields').hidden = !incluyeEquipo;
  $('partsFields').hidden = !incluyePiezas;
  actualizarTotal();
}

function parseConceptosText(text = '') {
  if (!text) return [];
  return text.split('|').map((item) => item.trim()).filter(Boolean).map((item) => {
    const match = item.match(/^(.*?)(?:\s*:\s*\$?([\d,]+(?:\.\d{1,2})?))?$/);
    if (!match) return { desc: item, monto: 0 };
    const desc = (match[1] || item).trim();
    const monto = Number((match[2] || '0').replace(/,/g, '')) || 0;
    return { desc, monto };
  }).filter((item) => item.desc && item.monto > 0);
}

function parsePiezasText(text = '') {
  if (!text) return [];
  let piezas;
  try {
    piezas = JSON.parse(text);
  } catch (error) {
    throw new Error('El detalle de piezas guardado no tiene un formato válido.');
  }
  if (!Array.isArray(piezas) || piezas.some((item) => !item || typeof item.desc !== 'string' || typeof item.modelo !== 'string')) {
    throw new Error('El detalle de piezas guardado no tiene un formato válido.');
  }
  return piezas.filter((item) => item.desc.trim()).map((item) => ({
    desc: item.desc.trim(),
    modelo: item.modelo.trim()
  }));
}

function normalizeTicketData(data = {}) {
  const conceptos = Array.isArray(data.conceptos) && data.conceptos.length
    ? data.conceptos
    : parseConceptosText(data['Conceptos'] || data.conceptosText || '');
  const piezas = Array.isArray(data.piezas) ? data.piezas : parsePiezasText(data['Detalle de piezas'] || data.piezasText || '');
  const montoPiezas = Number(data['Monto de piezas'] ?? data.montoPiezas ?? 0) || 0;
  const monto = Number(data['Monto total'] ?? data.monto ?? (conceptos.reduce((total, item) => total + Number(item.monto || 0), 0) + montoPiezas)) || 0;
  const anticipo = Number(data['Anticipo'] ?? data.anticipo ?? 0) || 0;
  const entregado = String(data.Entregado ?? data.entregado ?? 'No').toLowerCase() === 'si';
  const saldo = entregado ? 0 : Math.max(monto - anticipo, 0);

  return {
    folio: data.Folio || data.folio || '',
    fecha: data['Fecha recibido'] || data.fecha || '',
    cliente: data.Cliente || data.cliente || '',
    telefono: data.Telefono || data.telefono || '',
    tipoTicket: data['Tipo de ticket'] || data.tipoTicket || 'equipo',
    tipo: data['Tipo de equipo'] || data.tipo || '',
    marca: data.Marca || data.marca || '',
    modelo: data.Modelo || data.modelo || '',
    enciende: data.Enciende || data.enciende || '',
    falla: data['Falla reportada'] || data.falla || '',
    conceptos,
    piezas,
    montoPiezas,
    monto,
    anticipo,
    saldo,
    entregado,
    fechaEntrega: data['Fecha de entrega'] || data.fechaEntrega || ''
  };
}

function ticketIncluyeEquipo(ticket) {
  return ticket.tipoTicket !== 'piezas';
}

function ticketIncluyePiezas(ticket) {
  return ticket.tipoTicket === 'piezas' || ticket.tipoTicket === 'mixto';
}

function getTicketBalanceLabel(ticket) {
  if (ticket.entregado || Number(ticket.saldo || 0) <= 0) return 'Pagado / Liquidado';
  return 'Saldo pendiente';
}

function validarFormularioTicket(cliente, conceptos, piezas, tipoTicket, montoPiezas) {
  const incluyeEquipo = tipoTicket !== 'piezas';
  const incluyePiezas = tipoTicket !== 'equipo';
  $('err-r-cliente').hidden = Boolean(cliente);
  $('err-r-concepto').hidden = !incluyeEquipo || conceptos.length > 0;
  $('err-r-piezas').hidden = !incluyePiezas || piezas.length > 0;
  $('err-r-monto-piezas').hidden = !incluyePiezas || montoPiezas > 0;
  $('err-r-conexion').hidden = Boolean(sheetUrl);
  return Boolean(cliente) && (!incluyeEquipo || conceptos.length > 0) &&
    (!incluyePiezas || (piezas.length > 0 && montoPiezas > 0)) && Boolean(sheetUrl);
}

async function crearTicket() {
  const cliente = $('r-cliente').value.trim();
  const tipoTicket = $('r-contenido').value;
  const incluyeEquipo = tipoTicket !== 'piezas';
  const incluyePiezas = tipoTicket !== 'equipo';
  const conceptos = incluyeEquipo ? getConceptos() : [];
  const piezas = incluyePiezas ? getPiezas() : [];
  const montoPiezas = incluyePiezas ? parseFloat($('r-monto-piezas').value) || 0 : 0;
  if (!validarFormularioTicket(cliente, conceptos, piezas, tipoTicket, montoPiezas)) return;

  const monto = conceptos.reduce((total, item) => total + item.monto, montoPiezas);
  const anticipo = parseFloat($('r-anticipo').value) || 0;
  const data = {
    action: 'create',
    fecha: new Date().toLocaleDateString('es-MX'),
    cliente,
    telefono: $('r-telefono').value.trim(),
    tipoTicket,
    tipo: incluyeEquipo ? $('r-tipo').value : '',
    marca: incluyeEquipo ? $('r-marca').value.trim() : '',
    modelo: incluyeEquipo ? $('r-modelo').value.trim() : '',
    enciende: incluyeEquipo ? $('r-enciende').value : '',
    falla: incluyeEquipo ? $('r-falla').value.trim() : '',
    conceptosText: conceptos.map((item) => `${item.desc}: ${fmt(item.monto)}`).join(' | '),
    piezasText: JSON.stringify(piezas),
    montoPiezas,
    monto,
    anticipo
  };

  $('btnCrear').disabled = true;
  $('btnCrear').textContent = 'Guardando...';
  try {
    validarVersionSheet(await callSheet({}));
    const requestHash = await calcularHuellaSolicitud(data);
    let pending = leerEnvioPendiente();
    if (pending && pending.requestHash !== requestHash) {
      throw new Error('Hay otro envío pendiente con datos distintos. Verifica su estado antes de cambiar o crear un ticket.');
    }
    if (!pending) {
      pending = { requestId: crearIdSolicitud(), requestHash };
      localStorage.setItem(PENDING_CREATE_KEY, JSON.stringify(pending));
      actualizarAvisoEnvioPendiente();
    }

    const result = await callSheet({ ...data, requestId: pending.requestId, requestHash: pending.requestHash });
    if (!result.success) throw new Error(result.error || 'No se pudo guardar');
    localStorage.removeItem(PENDING_CREATE_KEY);
    actualizarAvisoEnvioPendiente();
    currentFolio = result.folio;
    currentTicketData = { ...data, folio: result.folio, conceptos, piezas, entregado: false };
    renderPreview(currentTicketData);
    $('clearFormButton').hidden = false;
  } catch (error) {
    actualizarAvisoEnvioPendiente();
    alert(`No se pudo guardar: ${error.message}\nSi hubo un error de conexión, verifica o reintenta el mismo envío antes de cambiar sus datos.`);
  } finally {
    $('btnCrear').disabled = false;
    $('btnCrear').textContent = 'Generar comprobante';
  }
}

async function guardarCambiosTicket() {
  const folio = $('btnCrear').dataset.editFolio;
  const cliente = $('r-cliente').value.trim();
  const tipoTicket = $('r-contenido').value;
  const incluyeEquipo = tipoTicket !== 'piezas';
  const incluyePiezas = tipoTicket !== 'equipo';
  const conceptos = incluyeEquipo ? getConceptos() : [];
  const piezas = incluyePiezas ? getPiezas() : [];
  const montoPiezas = incluyePiezas ? parseFloat($('r-monto-piezas').value) || 0 : 0;

  if (!validarFormularioTicket(cliente, conceptos, piezas, tipoTicket, montoPiezas) || !folio) return;

  const monto = conceptos.reduce((total, item) => total + item.monto, montoPiezas);
  const anticipo = parseFloat($('r-anticipo').value) || 0;
  const row = deliveryResults.find((item) => String(item.Folio) === String(folio));
  const status = row && String(row.Entregado).toLowerCase() === 'si' ? 'Si' : 'No';
  const payload = {
    fecha: row && row['Fecha recibido'] ? row['Fecha recibido'] : '',
    cliente,
    telefono: $('r-telefono').value.trim(),
    tipoTicket,
    tipo: incluyeEquipo ? $('r-tipo').value : '',
    marca: incluyeEquipo ? $('r-marca').value.trim() : '',
    modelo: incluyeEquipo ? $('r-modelo').value.trim() : '',
    enciende: incluyeEquipo ? $('r-enciende').value : '',
    falla: incluyeEquipo ? $('r-falla').value.trim() : '',
    conceptosText: conceptos.map((item) => `${item.desc}: ${fmt(item.monto)}`).join(' | '),
    piezasText: JSON.stringify(piezas),
    conceptos,
    piezas,
    montoPiezas,
    monto,
    anticipo,
    saldo: status === 'Si' ? 0 : Math.max(monto - anticipo, 0)
  };

  $('btnCrear').disabled = true;
  $('btnCrear').textContent = 'Guardando cambios...';

  try {
    validarVersionSheet(await callSheet({}));
    const result = await callSheet({
      action: 'update',
      folio,
      cliente: payload.cliente,
      telefono: payload.telefono,
      tipoTicket: payload.tipoTicket,
      tipo: payload.tipo,
      marca: payload.marca,
      modelo: payload.modelo,
      enciende: payload.enciende,
      falla: payload.falla,
      conceptosText: payload.conceptosText,
      conceptos: JSON.stringify(payload.conceptos),
      piezasText: payload.piezasText,
      montoPiezas: payload.montoPiezas,
      monto: payload.monto,
      anticipo: payload.anticipo,
      saldo: payload.saldo,
      entregado: status,
      fechaEntrega: row && row['Fecha de entrega'] ? row['Fecha de entrega'] : ''
    });

    if (!result.success) throw new Error(result.error || 'No se pudo actualizar');

    const verification = await callSheet({ action: 'get', query: folio });
    if (!verification.success) throw new Error('Se envió la actualización, pero no se pudo verificar el resultado en Google Sheets.');
    const savedRow = (verification.data || []).find((item) => String(item.Folio) === String(folio));
    if (!savedRow) throw new Error('Se envió la actualización, pero no se encontró el mismo folio al verificar Google Sheets.');
    if (
      String(savedRow.Conceptos || '') !== payload.conceptosText ||
      String(savedRow['Tipo de ticket'] || '') !== payload.tipoTicket ||
      String(savedRow['Detalle de piezas'] || '') !== payload.piezasText ||
      Number(savedRow['Monto de piezas'] || 0) !== payload.montoPiezas ||
      Number(savedRow['Monto total']) !== payload.monto ||
      Number(savedRow['Saldo pendiente']) !== payload.saldo ||
      String(savedRow.Entregado).toLowerCase() !== status.toLowerCase()
    ) {
      throw new Error('Google Sheets no refleja los conceptos, montos o estado enviados. Verifica la implementación de Apps Script y vuelve a consultar el folio.');
    }

    const updated = {
      ...row,
      Cliente: payload.cliente,
      Telefono: payload.telefono,
      'Tipo de ticket': payload.tipoTicket,
      'Tipo de equipo': payload.tipo,
      Marca: payload.marca,
      Modelo: payload.modelo,
      Enciende: payload.enciende,
      'Falla reportada': payload.falla,
      Conceptos: payload.conceptosText,
      'Detalle de piezas': payload.piezasText,
      'Monto de piezas': payload.montoPiezas,
      'Monto total': payload.monto,
      Anticipo: payload.anticipo,
      'Saldo pendiente': payload.saldo,
      Entregado: status,
      'Fecha de entrega': row && row['Fecha de entrega'] ? row['Fecha de entrega'] : ''
    };

    deliveryResults = deliveryResults.map((item) => String(item.Folio) === String(folio) ? updated : item);
    currentTicketData = { ...payload, folio, entregado: status === 'Si' };
    renderPreview(currentTicketData);
    renderDeliveryResults();
    $('ok-entregado').hidden = true;
    $('clearFormButton').hidden = false;
    $('btnCrear').dataset.editFolio = '';
    $('btnCrear').dataset.mode = '';
    $('btnCrear').textContent = 'Generar comprobante';
  } catch (error) {
    alert(`No se pudo guardar: ${error.message}`);
  } finally {
    $('btnCrear').disabled = false;
  }
}

function limpiarFormulario() {
  $('ticketForm').reset();
  $('conceptosList').innerHTML = '';
  $('piezasList').innerHTML = '';
  $('r-preview').innerHTML = '';
  $('clearFormButton').hidden = true;
  $('err-r-cliente').hidden = true;
  $('err-r-concepto').hidden = true;
  $('err-r-piezas').hidden = true;
  $('err-r-monto-piezas').hidden = true;
  $('err-r-conexion').hidden = true;
  $('btnCrear').dataset.editFolio = '';
  $('btnCrear').dataset.mode = '';
  $('btnCrear').textContent = 'Generar comprobante';
  currentFolio = null;
  currentTicketData = null;
  agregarConcepto();
  agregarPieza();
  actualizarCamposTicket();
  $('r-cliente').focus();
}

function renderPreview(ticket) {
  const saldo = Number(ticket.saldo ?? (ticket.monto - ticket.anticipo) ?? 0);
  const estadoLabel = getTicketBalanceLabel({ ...ticket, saldo, entregado: Boolean(ticket.entregado) });
  const equipo = ticketIncluyeEquipo(ticket)
    ? `<div class="t-row"><span class="t-label">Equipo</span><span>${escapeHtml(`${ticket.tipo} ${ticket.marca} ${ticket.modelo}`)}</span></div>`
    : '';
  const piezas = ticketIncluyePiezas(ticket)
    ? `<div class="t-section">Piezas y accesorios</div>${(ticket.piezas || []).map((item) => `<div class="t-row concept"><span>${escapeHtml(item.desc)}${item.modelo ? ` · Modelo: ${escapeHtml(item.modelo)}` : ''}</span></div>`).join('')}${ticket.tipoTicket === 'mixto' ? `<div class="t-row"><span class="t-label">Monto de piezas</span><span>${fmt(ticket.montoPiezas)}</span></div>` : ''}`
    : '';
  const conceptos = (ticket.conceptos || []).length
    ? `<div class="t-section">Servicio</div>${ticket.conceptos.map((item) => `<div class="t-row concept"><span>${escapeHtml(item.desc)}</span><span>${fmt(item.monto)}</span></div>`).join('')}`
    : '';
  $('r-preview').innerHTML = `<div class="ticket-outer"><div class="ticket-header"><div class="ticket-brand"><img class="ticket-logo" src="assets/logo-huntech.png" alt="Huntech"><div><div class="brand-name">HUNTECH</div><div class="sub2">Comprobante de servicio</div></div></div></div><div class="ticket-body"><div class="folio-pill"><span>Folio</span><strong>${escapeHtml(ticket.folio)}</strong></div><div class="ticket-meta"><div class="t-row"><span class="t-label">Fecha</span><span>${escapeHtml(ticket.fecha)}</span></div><div class="t-row"><span class="t-label">Cliente</span><span>${escapeHtml(ticket.cliente)}</span></div>${equipo}</div>${piezas}${conceptos}<div class="totales"><div class="t-row"><span>Monto total</span><span>${fmt(ticket.monto)}</span></div><div class="t-row"><span>Anticipo</span><span>${fmt(ticket.anticipo)}</span></div><div class="t-row saldo"><span>${estadoLabel}</span><span>${fmt(saldo)}</span></div></div><div class="footer-note"><span>Gracias por su preferencia.</span><small>Huntech · Servicio técnico</small></div></div></div><div class="download-wrap"><button type="button" class="primary-button" id="downloadButton">Descargar comprobante PDF</button><button type="button" class="secondary-button" id="copyClientDataButton">Copiar datos del cliente</button></div>`;
  $('r-preview').querySelector('.sub2').textContent = 'Comprobante';
  $('r-preview').querySelector('.footer-note small').textContent = 'Huntech';
  $('downloadButton').addEventListener('click', () => descargarPDF(currentTicketData));
  $('copyClientDataButton').addEventListener('click', () => copiarDatosCliente(ticket));
}

async function copiarDatosCliente(ticket) {
  const text = `Cliente: ${ticket.cliente}\nTeléfono: ${ticket.telefono || 'No proporcionado'}\nFolio: ${ticket.folio}`;
  const button = $('copyClientDataButton');

  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      textarea.remove();
      if (!copied) throw new Error('No se pudo copiar');
    }

    button.textContent = 'Copiado';
  } catch (error) {
    button.textContent = 'No se pudo copiar';
  }

  window.setTimeout(() => {
    if (button.isConnected) button.textContent = 'Copiar datos del cliente';
  }, 1800);
}

function llenarFormularioDesdeTicket(ticket) {
  const normalized = normalizeTicketData(ticket);
  const conceptos = normalized.conceptos.length
    ? normalized.conceptos
    : (normalized.tipoTicket === 'equipo' ? [{ desc: 'Diagnóstico', monto: normalized.monto || 0 }] : []);

  $('ticketForm').reset();
  $('conceptosList').innerHTML = '';
  $('piezasList').innerHTML = '';
  conceptos.forEach((item) => agregarConcepto(item.desc, item.monto));
  if (!conceptos.length) agregarConcepto();
  normalized.piezas.forEach((item) => agregarPieza(item.desc, item.modelo));
  if (!normalized.piezas.length) agregarPieza();
  $('r-cliente').value = normalized.cliente || '';
  $('r-telefono').value = normalized.telefono || '';
  $('r-contenido').value = normalized.tipoTicket;
  $('r-tipo').value = normalized.tipo || 'Laptop';
  $('r-marca').value = normalized.marca || '';
  $('r-modelo').value = normalized.modelo || '';
  $('r-enciende').value = normalized.enciende || 'Si';
  $('r-falla').value = normalized.falla || '';
  $('r-monto-piezas').value = normalized.montoPiezas || '';
  $('r-anticipo').value = normalized.anticipo || 0;
  actualizarCamposTicket();
  $('btnCrear').dataset.editFolio = normalized.folio || '';
  $('btnCrear').dataset.mode = 'edit';
  $('btnCrear').textContent = 'Guardar cambios';
  actualizarTotal();
}

async function buscarTicket(prefix) {
  const query = $(`${prefix}-folio`).value.trim();
  $(`err-${prefix}-folio`).hidden = true;
  if (!sheetUrl) return;

  try {
    const result = await callSheet({ action: 'get', query });
    if (!result.success) throw new Error('No se encontraron tickets con ese dato');
    deliveryResults = result.data || [];
    renderDeliveryResults();
  } catch (error) {
    if (query) {
      $(`err-${prefix}-folio`).textContent = error.message || 'No se encontró un ticket con ese dato.';
      $(`err-${prefix}-folio`).hidden = false;
    }
    $(`${prefix}-datos`).innerHTML = '';
    deliveryResults = [];
  }
}

function renderDeliveryResults() {
  const visible = deliveryResults.filter((data) => {
    const ticket = normalizeTicketData(data);
    return deliveryFilter === 'todos' || (deliveryFilter === 'entregados' ? ticket.entregado : !ticket.entregado);
  });

  $('e-datos').innerHTML = visible.length ? visible.map((data) => {
    const ticket = normalizeTicketData(data);
    const saldoLabel = getTicketBalanceLabel(ticket);
    const actions = ticket.entregado
      ? `<div class="delivery-actions"><button type="button" class="secondary-button" data-edit-folio="${escapeHtml(ticket.folio)}">Editar ticket</button><button type="button" class="secondary-button" data-reprint-folio="${escapeHtml(ticket.folio)}">Reimprimir ticket</button></div>`
      : `<div class="delivery-actions"><button type="button" class="primary-button deliver-result-button" data-folio="${escapeHtml(ticket.folio)}">Marcar como entregado</button><button type="button" class="secondary-button" data-edit-folio="${escapeHtml(ticket.folio)}">Editar ticket</button><button type="button" class="secondary-button" data-reprint-folio="${escapeHtml(ticket.folio)}">Reimprimir ticket</button></div>`;
    const estadoTexto = ticket.entregado ? `Entregado el ${escapeHtml(ticket.fechaEntrega || '—')}` : 'Pendiente';
    const equipo = ticketIncluyeEquipo(ticket) ? escapeHtml(`${ticket.tipo} ${ticket.marca} ${ticket.modelo}`) : '';
    const piezas = ticketIncluyePiezas(ticket)
      ? `<br>Piezas: ${ticket.piezas.map((item) => `${escapeHtml(item.desc)}${item.modelo ? ` (${escapeHtml(item.modelo)})` : ''}`).join(', ')}`
      : '';
    const falla = ticketIncluyeEquipo(ticket) ? `<br>Falla reportada: ${escapeHtml(ticket.falla || '—')}` : '';
    return `<article class="delivery-result"><div class="folio-display"><strong>${escapeHtml(ticket.cliente)}</strong>${equipo ? ` - ${equipo}` : ''}${piezas}<br>Folio: ${escapeHtml(ticket.folio)}<br>Teléfono: ${escapeHtml(ticket.telefono)}<br>Recibido: ${escapeHtml(ticket.fecha)} - ${saldoLabel}: ${fmt(ticket.saldo)}${falla}<br>Estado: ${estadoTexto}</div>${actions}</article>`;
  }).join('') : '<p class="hint">No hay tickets en este filtro.</p>';

  document.querySelectorAll('.deliver-result-button').forEach((button) => button.addEventListener('click', () => marcarEntregado(button.dataset.folio)));
  document.querySelectorAll('[data-edit-folio]').forEach((button) => button.addEventListener('click', () => editarTicket(button.dataset.editFolio)));
  document.querySelectorAll('[data-reprint-folio]').forEach((button) => button.addEventListener('click', () => reimprimirTicket(button.dataset.reprintFolio)));
}

function editarTicket(folio) {
  const ticket = deliveryResults.find((item) => String(item.Folio) === String(folio));
  if (!ticket) return;
  llenarFormularioDesdeTicket(ticket);
  cambiarTab('recibir');
  $('ok-entregado').hidden = true;
}

function reimprimirTicket(folio) {
  const ticket = deliveryResults.find((item) => String(item.Folio) === String(folio));
  if (!ticket) return;
  const normalized = normalizeTicketData(ticket);
  descargarPDF({
    folio: normalized.folio,
    fecha: normalized.fecha,
    cliente: normalized.cliente,
    tipoTicket: normalized.tipoTicket,
    tipo: normalized.tipo,
    marca: normalized.marca,
    modelo: normalized.modelo,
    piezas: normalized.piezas,
    montoPiezas: normalized.montoPiezas,
    conceptos: normalized.conceptos.length
      ? normalized.conceptos
      : (ticketIncluyeEquipo(normalized) ? [{ desc: 'Servicio', monto: normalized.monto }] : []),
    monto: normalized.monto,
    anticipo: normalized.anticipo,
    saldo: normalized.saldo,
    entregado: normalized.entregado
  });
}

async function marcarEntregado(folio) {
  const fechaEntrega = new Date().toLocaleDateString('es-MX');
  const button = document.querySelector(`[data-folio="${CSS.escape(folio)}"]`);
  if (button) {
    button.disabled = true;
    button.textContent = 'Actualizando...';
  }

  try {
    const result = await callSheet({ action: 'deliver', folio, fechaEntrega });
    if (!result.success) throw new Error(result.error || 'No se pudo actualizar');

    deliveryResults = deliveryResults.map((data) => {
      if (String(data.Folio) !== String(folio)) return data;
      return { ...data, Entregado: 'Si', 'Fecha de entrega': fechaEntrega, 'Saldo pendiente': 0 };
    });

    renderDeliveryResults();
    $('ok-entregado').hidden = false;
    $('ok-entregado').textContent = `El ticket ${folio} fue marcado como entregado y su saldo quedó pagado/liquidado.`;
  } catch (error) {
    if (button) {
      button.disabled = false;
      button.textContent = 'Marcar como entregado';
    }
    alert(`No se pudo actualizar: ${error.message}`);
  }
}

async function loadImageFromUrl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar el logo del ticket.'));
    img.src = url;
  });
}

async function descargarPDF(ticket) {
  const { jsPDF } = window.jspdf;
  const width = 100;
  const height = 130 + Math.max(0, (ticket.conceptos || []).length - 1) * 5 + (ticket.piezas || []).length * 7;
  const doc = new jsPDF({ unit: 'mm', format: [width, height] });
  const orange = [240, 90, 40];
  const gray = [85, 85, 85];
  const monto = Number(ticket.monto || 0);
  const anticipo = Number(ticket.anticipo || 0);
  const saldo = Number(ticket.saldo ?? Math.max(monto - anticipo, 0));
  const saldoLabel = getTicketBalanceLabel({ ...ticket, saldo, entregado: Boolean(ticket.entregado) });

  let logoImage = null;
  try {
    logoImage = await loadImageFromUrl('assets/logo-huntech.png');
  } catch (error) {
    console.warn(error.message);
  }

  doc.setFillColor(...orange);
  doc.rect(0, 0, width, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  if (logoImage) {
    doc.addImage(logoImage, 'PNG', 8, 5, 12, 12);
    doc.text('HUNTECH', 24, 10);
  } else {
    doc.text('HUNTECH', width / 2, 10, { align: 'center' });
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  if (logoImage) {
    doc.text('Comprobante', 24, 16);
  } else {
    doc.text('Comprobante', width / 2, 16, { align: 'center' });
  }

  let y = 30;
  doc.setTextColor(...orange);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`Folio: ${ticket.folio}`, width / 2, y, { align: 'center' });
  y += 8;
  doc.setDrawColor(...orange);
  doc.line(6, y - 4, width - 6, y - 4);
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);

  const field = (label, value) => {
    doc.setTextColor(...gray);
    doc.text(label, 6, y);
    doc.setTextColor(0, 0, 0);
    doc.text(String(value || ''), width - 6, y, { align: 'right' });
    y += 5;
  };

  field('Fecha:', ticket.fecha);
  field('Cliente:', ticket.cliente);
  if (ticketIncluyeEquipo(ticket)) {
    field('Equipo:', `${ticket.tipo} ${ticket.marca} ${ticket.modelo}`.trim());
  }
  y += 3;

  if (ticketIncluyePiezas(ticket)) {
    doc.setTextColor(...orange);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('PIEZAS Y ACCESORIOS', 6, y);
    y += 5;

    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    (ticket.piezas || []).forEach((item) => {
      const description = `${item.desc}${item.modelo ? ` · Modelo: ${item.modelo}` : ''}`;
      const lines = doc.splitTextToSize(description, width - 12);
      doc.text(lines, 6, y);
      y += 4.4 * lines.length;
    });
    if (ticket.tipoTicket === 'mixto') {
      field('Monto de piezas:', fmt(ticket.montoPiezas));
      y += 1;
    }
  }

  if ((ticket.conceptos || []).length) {
    doc.setTextColor(...orange);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('SERVICIO', 6, y);
    y += 5;

    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    (ticket.conceptos || []).forEach((item) => {
      const lines = doc.splitTextToSize(item.desc, width - 30);
      doc.text(lines, 6, y);
      doc.text(`$${(Number(item.monto) || 0).toFixed(2)}`, width - 6, y, { align: 'right' });
      y += 4.4 * lines.length;
    });
  }

  y += 3;
  doc.setFillColor(247, 247, 247);
  doc.rect(6, y - 4, width - 12, 18, 'F');
  let by = y;
  doc.setFontSize(9);
  doc.text('Monto total', 9, by);
  doc.text(`$${monto.toFixed(2)}`, width - 9, by, { align: 'right' });
  by += 5;
  doc.text('Anticipo', 9, by);
  doc.text(`$${anticipo.toFixed(2)}`, width - 9, by, { align: 'right' });
  by += 6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...orange);
  doc.text(saldoLabel, 9, by);
  doc.text(`$${saldo.toFixed(2)}`, width - 9, by, { align: 'right' });

  y += 22;
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Gracias por su preferencia.', width / 2, y, { align: 'center' });
  doc.setTextColor(...gray);
  doc.text('Huntech', width / 2, y + 5, { align: 'center' });
  doc.save(`ticket-${ticket.folio}.pdf`);
}

init();
