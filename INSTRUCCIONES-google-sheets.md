# Huntech Comprobantes

## Publicar en GitHub Pages

La página principal `index.html` muestra la tarjeta digital pública de Huntech. El sistema de comprobantes se encuentra por separado en `tickets.html`, para que los visitantes de la página principal no tengan que pasar por el sistema de tickets.

Sube al repositorio estos elementos conservando sus carpetas:

```
index.html
tickets.html
assets/logo-huntech.png
assets/huntech-contacto.vcf
css/tarjeta.css
css/styles.css
js/app.js
```

En **Settings > Pages**, selecciona la rama que contiene estos archivos y la carpeta `/ (root)`. Comparte la URL base del sitio para mostrar la tarjeta. El sistema de comprobantes solo se abre usando la ruta `/tickets.html`.

## Usuarios iniciales

| Usuario | Contraseña | Rol |
| --- | --- | --- |
| `tecnico` | `tecnico123` | Captura tickets y gestiona entregas |
| `administrador` | `admin123` | Configura Google Sheets y usa todo el sistema |

Las credenciales están en `js/app.js`. Este login solo controla el acceso de la interfaz: al ser una aplicación estática, no es un mecanismo de seguridad fuerte. Para proteger datos sensibles se necesita autenticación en un servidor o proveedor externo.

## Conectar Google Sheets

## Paso 1 — Crea la hoja
1. Ve a https://sheets.google.com y crea una hoja nueva.
2. Ponle de nombre a la pestaña inferior exactamente: `Tickets`
3. En la fila 1, pega estos encabezados, uno por columna (de A a U):

```
Folio | Fecha recibido | Cliente | Telefono | Tipo de equipo | Marca | Modelo | Enciende | Falla reportada | Conceptos | Monto total | Anticipo | Saldo pendiente | Entregado | Fecha de entrega | Clave de solicitud | Huella de solicitud | Estado de solicitud | Tipo de ticket | Detalle de piezas | Monto de piezas
```

Si la hoja ya existe, conserva sus columnas A:O y agrega en P1:U1 los encabezados que faltan de la lista anterior. Las columnas P:R permiten reconocer reintentos y descartar de forma segura una solicitud pendiente sin almacenar datos del cliente en el navegador. Las columnas S:U guardan la modalidad del ticket, las piezas y su monto. Las filas de cancelación guardan solo metadatos en P:R y no tienen folio, por lo que no aparecen en las búsquedas de tickets.

Los tickets nuevos usan folios con el formato `yyMMdd-HHmmss-XXXXXXXXXXXX`; los folios existentes se conservan.

## Paso 2 — Agrega el script
1. En tu hoja, ve a **Extensiones > Apps Script**
2. Borra todo el contenido que aparezca por defecto
3. Pega exactamente el código de la sección "CÓDIGO" (más abajo)
4. Guarda (Ctrl+S). Ponle un nombre al proyecto, ej. "Huntech Tickets"

**IMPORTANTE:** esta versión usa peticiones **GET con JSONP**. Esto evita el bloqueo CORS que puede ocurrir cuando GitHub Pages intenta leer directamente la respuesta de Apps Script. Los envíos tienen una clave y una huella SHA-256: si se pierde la respuesta después de agregar la fila, un reintento devuelve el mismo folio en vez de crear otra fila.

## Paso 3 — Publica el script como aplicación web
1. Botón azul **Implementar > Nueva implementación**
2. Click en el engrane ⚙️ y elige **Aplicación web**
3. Configuración:
   - Ejecutar como: **Yo (tu correo)**
   - Quién tiene acceso: **Cualquier usuario**
4. Click en **Implementar**
5. Autoriza los permisos cuando te lo pida
6. Copia la **URL de la aplicación web** (termina en `/exec`)

**Si ya tenías una implementación anterior:** no basta con guardar el código nuevo. Debes ir a Implementar > Administrar implementaciones > icono de lápiz (editar) > en "Versión" elige "Nueva versión" > Implementar. La URL se mantiene igual. Es necesario actualizar la implementación después de pegar el código de abajo.

## Paso 4 — Prueba la URL directo
Antes de usar el formulario, pega la URL (termina en `/exec`) en una pestaña nueva del navegador. Debe mostrar `status: "ok"`, `version: 2` y `schemaReady: true`. Si en cambio pide iniciar sesión o da error, el problema está en la implementación, no en el HTML.

## Paso 5 — Pega la URL en el formulario HTML
1. Abre el sistema de comprobantes en `https://tu-usuario.github.io/huntech-comprobantes/tickets.html`
2. Pega la URL en el campo de configuración de arriba
3. Pulsa **Guardar** y después **Probar conexión**. Debe aparecer "Conexión correcta con Google Sheets."
4. Si actualizas un sistema existente, agrega los encabezados S:U de la lista anterior y reemplaza el código de Apps Script por el de esta guía; después publica una nueva versión de la aplicación web. La prueba de conexión debe indicar que la estructura está lista; si faltan encabezados o la versión del script no es compatible, el formulario no permitirá guardar.
5. Publica también los cambios de `tickets.html` y `js/app.js` en la rama/carpeta configuradas en GitHub Pages. Después recarga la página de comprobantes para usar la versión actualizada.
6. Listo

### Reintentos después de un error

Si se pierde la respuesta del servidor, no vuelvas a capturar un ticket distinto todavía. El formulario conserva localmente solo la clave aleatoria y la huella del envío, no los datos del cliente. Vuelve a ingresar exactamente los mismos datos y reintenta, o usa **Verificar estado del envío** después de recargar la página. Si Apps Script encuentra la fila, devuelve el folio existente; si confirma que no existe, libera el intento pendiente.

Editar un ticket actualiza la fila del mismo folio. Después de guardar, la página vuelve a consultar Google Sheets y muestra un error si los conceptos, las piezas, los montos o el estado no coinciden con lo enviado. Editar no cambia la fecha original de recepción.

### Si aparece "No se pudo conectar"

- Confirma que pegaste la URL de la aplicación web que termina exactamente en `/exec`, no la URL del editor de Apps Script.
- En la implementación, configura **Ejecutar como: Yo** y **Quién tiene acceso: Cualquier usuario**.
- Después de modificar el código, usa **Implementar > Administrar implementaciones > Editar > Nueva versión > Implementar**.
- Borra la URL guardada y vuelve a pegarla si pertenece a otra hoja o a otra implementación.

---

## CÓDIGO (pegar en Apps Script)

Pega únicamente el código que está entre las líneas de apertura y cierre. **No copies** la palabra `javascript` de la primera línea ni los caracteres de las comillas invertidas. La primera línea dentro del editor debe ser exactamente `function doGet(e) {`.

```javascript
function doGet(e) {
  var params = e.parameter;
  var action = params.action;
  var callback = params.callback;
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Tickets");
  if (!sheet) return respond({ success: false, error: "No se encontró la pestaña Tickets" }, callback);

  if (!action) {
    return respond({ status: "ok", version: 2, schemaReady: hasTicketColumns(sheet) }, callback);
  }

  if ((action === "create" || action === "update") && !hasTicketColumns(sheet)) {
    return respond({ success: false, error: "Agrega los encabezados Tipo de ticket, Detalle de piezas y Monto de piezas en S1:U1" }, callback);
  }

  if (action === "create") {
    if (!validRequest(params)) return respond({ success: false, error: "Clave o huella de solicitud inválida" }, callback);
    return withRequestLock(function() {
      var existingRow = findRequestRow(sheet, params.requestId);
      if (existingRow) {
        var storedHash = String(sheet.getRange(existingRow, 17).getValue());
        var storedStatus = String(sheet.getRange(existingRow, 18).getValue());
        if (storedHash !== params.requestHash) {
          return respond({ success: false, error: "La clave de solicitud ya existe con datos distintos" }, callback);
        }
        if (storedStatus === "cancelled") {
          return respond({ success: false, error: "Este intento ya fue resuelto como no guardado; inicia una solicitud nueva" }, callback);
        }
        if (storedStatus !== "created") return respond({ success: false, error: "El estado de la solicitud guardada no es válido" }, callback);
        return respond({ success: true, folio: sheet.getRange(existingRow, 1).getValue(), duplicate: true }, callback);
      }

      var folio = Utilities.formatDate(new Date(), "America/Mexico_City", "yyMMdd-HHmmss") + "-" + params.requestId.substring(0, 12).toUpperCase();
      var monto = parseFloat(params.monto) || 0;
      var montoPiezas = parseFloat(params.montoPiezas) || 0;
      var anticipo = parseFloat(params.anticipo) || 0;
      var saldo = Math.max(monto - anticipo, 0);
      sheet.appendRow([
        folio, params.fecha, params.cliente, params.telefono, params.tipo,
        params.marca, params.modelo, params.enciende, params.falla,
        params.conceptosText, monto, anticipo, saldo,
        "No", "", params.requestId, params.requestHash, "created",
        params.tipoTicket || "equipo", params.piezasText || "[]", montoPiezas
      ]);
      SpreadsheetApp.flush();
      return respond({ success: true, folio: folio }, callback);
    });
  }

  if (action === "checkCreate") {
    if (!validRequest(params)) return respond({ success: false, error: "Clave o huella de solicitud inválida" }, callback);
    return withRequestLock(function() {
      var row = findRequestRow(sheet, params.requestId);
      if (!row) {
        sheet.appendRow([
          "", "", "", "", "", "", "", "", "", "", "", "", "", "", "",
          params.requestId, params.requestHash, "cancelled", "", "", ""
        ]);
        SpreadsheetApp.flush();
        return respond({ success: true, exists: false }, callback);
      }
      var storedHash = String(sheet.getRange(row, 17).getValue());
      var storedStatus = String(sheet.getRange(row, 18).getValue());
      if (storedHash !== params.requestHash) {
        return respond({ success: false, error: "La clave de solicitud existe con datos distintos" }, callback);
      }
      if (storedStatus === "cancelled") {
        return respond({ success: true, exists: false }, callback);
      }
      if (storedStatus !== "created") return respond({ success: false, error: "El estado de la solicitud guardada no es válido" }, callback);
      return respond({ success: true, exists: true, folio: sheet.getRange(row, 1).getValue() }, callback);
    });
  }

  if (action === "deliver") {
    var row = findRow(sheet, params.folio);
    if (!row) return respond({ success: false, error: "Folio no encontrado" }, callback);
    sheet.getRange(row, 14).setValue("Si");
    sheet.getRange(row, 15).setValue(params.fechaEntrega);
    sheet.getRange(row, 13).setValue(0);
    return respond({ success: true }, callback);
  }

  if (action === "update") {
    var row = findRow(sheet, params.folio);
    if (!row) return respond({ success: false, error: "Folio no encontrado" }, callback);
    var entregado = String(params.entregado || "No").toLowerCase() === "si" ? "Si" : "No";
    var monto = parseFloat(params.monto) || 0;
    var anticipo = parseFloat(params.anticipo) || 0;
    sheet.getRange(row, 3).setValue(params.cliente);
    sheet.getRange(row, 4).setValue(params.telefono);
    sheet.getRange(row, 5).setValue(params.tipo);
    sheet.getRange(row, 6).setValue(params.marca);
    sheet.getRange(row, 7).setValue(params.modelo);
    sheet.getRange(row, 8).setValue(params.enciende);
    sheet.getRange(row, 9).setValue(params.falla);
    sheet.getRange(row, 10).setValue(params.conceptosText);
    sheet.getRange(row, 11).setValue(monto);
    sheet.getRange(row, 12).setValue(anticipo);
    sheet.getRange(row, 13).setValue(entregado === "Si" ? 0 : Math.max(monto - anticipo, 0));
    sheet.getRange(row, 14).setValue(entregado);
    sheet.getRange(row, 15).setValue(params.fechaEntrega || "");
    sheet.getRange(row, 19).setValue(params.tipoTicket || "equipo");
    sheet.getRange(row, 20).setValue(params.piezasText || "[]");
    sheet.getRange(row, 21).setValue(parseFloat(params.montoPiezas) || 0);
    SpreadsheetApp.flush();
    return respond({ success: true }, callback);
  }

  if (action === "get") {
    var rows = findRows(sheet, params.query || params.folio);
    if (!rows.length) return respond({ success: false, error: "Folio no encontrado" }, callback);
    var headers = sheet.getRange(1, 1, 1, 21).getValues()[0];
    var data = rows.map(function(row) {
      var values = sheet.getRange(row, 1, 1, 21).getValues()[0];
      var obj = {};
      headers.forEach(function(h, i) { obj[h] = values[i]; });
      return obj;
    });
    return respond({ success: true, data: data }, callback);
  }

  return respond({ success: false, error: "Accion no reconocida" }, callback);
}

function findRows(sheet, query) {
  var values = sheet.getDataRange().getValues();
  var search = normalize(query);
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    if (values[i][0] && [values[i][0], values[i][2], values[i][3]].some(function(value) {
      return normalize(value).indexOf(search) !== -1;
    })) rows.push(i + 1);
  }
  return rows;
}

function findRow(sheet, query) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  var folios = sheet.getRange(2, 1, lastRow - 1, 1).getDisplayValues();
  for (var i = 0; i < folios.length; i++) {
    if (String(folios[i][0]).trim() === String(query || "").trim()) return i + 2;
  }
  return null;
}

function findRequestRow(sheet, requestId) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  var requestIds = sheet.getRange(2, 16, lastRow - 1, 1).getValues();
  for (var i = 0; i < requestIds.length; i++) {
    if (String(requestIds[i][0]) === requestId) return i + 2;
  }
  return null;
}

function validRequest(params) {
  return /^[0-9a-f]{32}$/.test(params.requestId || "") &&
    /^[0-9a-f]{64}$/.test(params.requestHash || "");
}

function hasTicketColumns(sheet) {
  if (sheet.getMaxColumns() < 21) return false;
  var headers = sheet.getRange(1, 19, 1, 3).getValues()[0];
  return headers[0] === "Tipo de ticket" &&
    headers[1] === "Detalle de piezas" &&
    headers[2] === "Monto de piezas";
}

function withRequestLock(callback) {
  var lock = LockService.getScriptLock();
  lock.waitLock(8000);
  try {
    return callback();
  } finally {
    lock.releaseLock();
  }
}

function normalize(value) {
  return String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
}

function respond(obj, callback) {
  var json = JSON.stringify(obj);
  if (callback) {
    return ContentService.createTextOutput(callback + "(" + json + ")")
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json)
    .setMimeType(ContentService.MimeType.JSON);
}
```
