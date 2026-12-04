# Pase UCIN v2.0: guía técnica y arquitectura

> **Desde la v2.0 el pase es compartido:** Firebase Authentication (una cuenta por colega, aprobación y roles por el administrador) + Cloud Firestore (São Paulo) con **cifrado de extremo a extremo**. Cada registro se cifra en el dispositivo con AES-GCM 256 usando la *clave de la unidad* (PBKDF2-SHA256, 250.000 iteraciones); Firebase solo guarda texto cifrado. Las reglas de seguridad están en `firestore.rules`. Las secciones 1 y 5 de abajo describen la v1 (solo local) y quedan como referencia histórica.


Aplicación web para el pase médico diario de la UCIN, con módulos de Alto y Bajo Riesgo Obstétrico y de Perinatología.

## 1. Qué hay en esta versión y qué falta

| Requisito | Estado en v1.0 |
|---|---|
| Fichas de pacientes con 9 secciones (A–I), formularios, edición y búsqueda | ✅ Funciona |
| Almacenamiento persistente | ✅ **Solo local** (IndexedDB del navegador, en un único dispositivo) |
| Generación del pase (censo, sector, cama, paciente) | ✅ Funciona, con fecha y hora de generación y usuario |
| Exportación PDF (oficio, A4 o A3, apaisado y en varias páginas), Excel (3 hojas) e impresión | ✅ Funciona |
| Panel, censo con filtros, alertas configurables, comparación entre fechas e historial | ✅ Funciona |
| Usuarios con roles (administrador, médico, consulta) y auditoría de cada cambio | ✅ Funciona, **pero la autenticación es local** |
| Respaldos | ✅ Archivo cifrado (AES-256-GCM, la clave la elige el usuario) |
| Comunicaciones cifradas y servidor con autenticación real | ⛔ **Requiere la versión de producción (sección 4)** |
| Uso compartido entre varios médicos o dispositivos | ⛔ Requiere la versión de producción |

**Limitación importante.** En v1.0 no hay servidor. Las claves solo protegen el acceso a la app en ese navegador. Los datos no están cifrados en reposo. Quien tenga acceso al equipo con la sesión del sistema operativo abierta puede leerlos con herramientas del navegador. Por eso, según las propias especificaciones del proyecto, **esta versión no debe almacenar datos identificables de pacientes reales**. Hasta migrar, use cama, iniciales o un código interno.

## 2. Etapa 1: estructura de datos

Desde la v1.1 las columnas del pase siguen el documento "PASE UCIN" de la unidad (11 columnas: Paciente · Antecedentes y diagnósticos · EG, peso y balance · Vías · Aportes · Respiratorio · Tratamiento · Labos de 3 días sin gases · Cultivos, estudios y labo nutricional · Pendientes próximos · Pendientes alejados). Obstetricia y perinatología tienen además una vista en tabla con las columnas del pase obstétrico y perinatológico.

| Tabla (store) | Qué guarda | Persistencia |
|---|---|---|
| `patients` | Datos estructurales: cama, sector, complejidad, identificación, EG y PN, grupo y factor, antecedentes, diagnósticos, scores, ingreso, alta prevista y egreso | Se conserva entre jornadas |
| `dailies` (id = paciente_fecha) | Datos variables del día: peso, peso de cálculo, longitud, PC, ingresos, egresos y diuresis; `nut{}` (aportes) y `resp{}` (soporte y parámetros por modalidad); indicaciones para la guardia | Uno por día, con historial completo |
| `accesses` | Accesos vasculares y dispositivos: tipo, ubicación, colocación, estado y retiro previsto o real | Lista con historial; los retirados se conservan |
| `meds` | Tratamientos: categoría, nombre, dosis, unidad, vía, intervalo, inicio, duración, fin, estado y suspensión | Lista con historial |
| `labs` | `tipo: lab` o `gas`, fecha y hora, valores `v{}`, tipo de muestra (en gases) y otros | Historial completo |
| `cultures` / `studies` | Cultivos (estado, germen, antibiograma) y estudios (resultado, observaciones, imagen) | Historial completo |
| `pendings` | `tipo: proximo` o `alejado`, categoría, fecha, prioridad y estado | Historial completo |
| `obstetric` / `perinatal` | Módulos 2 y 3; en perinatología, un arreglo `fetos[]` por embarazo | — |
| `audit` | Fecha y hora, usuario, acción, registro y cambios campo por campo (antes y después) | Solo se agrega, nunca se edita |
| `users` / `settings` | Usuarios (clave con PBKDF2-SHA256) y configuración de alertas y umbrales | — |

Con fecha de trabajo D, el pase usa el registro diario de D. Si ese día no tiene carga, muestra el último registro previo marcado con su fecha (etiqueta naranja). El dato nunca se copia ni se guarda automáticamente. El botón "Traer del día anterior" es manual: deja un borrador que hay que revisar y guardar.

## 3. Reglas clínicas implementadas

- **No se completa ningún dato.** Un cálculo se hace solo cuando están cargados todos sus datos de entrada. Si falta alguno, se muestra "no calculable" y se indica qué falta.
- **Cargado, calculado y vacío se ven distintos.** Lo calculado aparece en azul, en cursiva y con ƒ (en el PDF lleva `*`). Lo vacío figura como "s/d" en gris, y los campos vacíos tienen borde punteado.
- **Cada cálculo muestra su fórmula con los números usados** en la ficha, en el tooltip del pase y en el historial. Fórmulas:
  - EG corregida = EG al nacer + días de vida
  - Balance = ingresos − egresos
  - Diuresis = ml ÷ kg ÷ horas
  - GIR = % dextrosa × ml/kg/día ÷ 144
  - Fin de tratamiento = inicio + duración − 1 (con la convención "día 1"); el conteo de días es configurable (día de inicio = 1 o 0)
- **Los resultados no se interpretan.** Ningún valor de laboratorio se marca como normal ni patológico.
- **Los tratamientos nunca se modifican solos.** Si pasa la fecha de fin, el tratamiento sigue "Activo" y aparece una alerta roja para que lo verifique el médico.
- Las unidades se muestran siempre, y los resultados llevan fecha y hora.
- Cada corrección queda en la auditoría con los valores anterior y nuevo.

## 4. Arquitectura de producción recomendada (Etapa 2)

Se mantiene el mismo frontend y se cambia la capa `db.js` por un adaptador a servidor. La opción más directa, porque ya usás GitHub Pages con Firebase en otra app:

- **Hosting:** Firebase Hosting o GitHub Pages, siempre con HTTPS.
- **Autenticación:** Firebase Authentication con correo y contraseña, más segundo factor. El administrador da de alta a los usuarios; el registro libre queda deshabilitado.
- **Roles:** custom claims (`admin`, `medico`, `consulta`) asignados con una Cloud Function que solo puede ejecutar un administrador.
- **Base de datos:** Cloud Firestore, en la región `southamerica-east1` (São Paulo). Las colecciones se corresponden 1 a 1 con los stores de la sección 2.
- **Auditoría en servidor:** una Cloud Function con trigger `onWrite` escribe en `audit`. La app no puede escribir ni borrar esa colección.
- **Respaldos:** export programado de Firestore a Cloud Storage, con retención de 30 a 90 días.
- **Offline:** con la persistencia offline de Firestore, la app sigue funcionando sin red y sincroniza al volver la conexión.

Esbozo de reglas de Firestore (es un diseño: debe probarse con el emulador antes de usarlo):

```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    function role() { return request.auth.token.role; }
    function signedIn() { return request.auth != null && request.auth.token.email_verified; }
    match /audit/{id} { allow read: if signedIn() && role() == 'admin'; allow write: if false; }
    match /users/{id} { allow read: if signedIn() && (role() == 'admin' || request.auth.uid == id); allow write: if false; }
    match /{col}/{id} {
      allow read: if signedIn() && role() in ['admin', 'medico', 'consulta'];
      allow create, update: if signedIn() && role() in ['admin', 'medico'];
      allow delete: if signedIn() && role() == 'admin';
    }
  }
}
```

**Ley 25.326 (datos de salud = datos sensibles).** Además de lo técnico, hace falta:

- autorización de la institución y, si corresponde, del comité de docencia o ética;
- inscripción de la base ante la AAIP;
- un acuerdo de tratamiento de datos con el proveedor de la nube;
- revisar la transferencia internacional (Brasil y EE. UU. no figuran entre los países con nivel adecuado: se requieren cláusulas contractuales);
- política de acceso mínimo y procedimiento ante incidentes.

No soy abogado: conviene validar este punto con el área legal o de sistemas del hospital.

## 5. Instalación y uso de v1.0

1. Subir la carpeta completa (con `index.html`, `css/` y `js/`) a un repositorio y publicarla con GitHub Pages, igual que tus otras apps. También funciona abriendo `index.html` directamente en Chrome o Edge.
2. En el primer acceso, crear el usuario administrador.
3. En **Configuración**:
   - ajustar los umbrales de alertas al protocolo de la unidad (los valores iniciales de días de catéter son solo ejemplos);
   - cargar los pacientes DEMO para probar;
   - hacer respaldos cifrados periódicos.
4. Las librerías de PDF y Excel se descargan de cdnjs la primera vez, así que se necesita conexión para exportar. Sin conexión, use **Imprimir → Guardar como PDF**.

Las unidades de laboratorio se editan en `js/calc.js` (`LAB_GROUPS`). Por ejemplo, la PCR está en mg/L; cambiarla si el laboratorio informa en mg/dL.

## 6. Pruebas realizadas (Etapa 8)

Se probó en Chrome automatizado con datos DEMO:

- creación del administrador y carga de demostración;
- las 11 pestañas del paciente y los 9 módulos y vistas, sin errores de consola;
- guardado de peso con verificación de los cálculos (por ejemplo, 880 − 860 = +20 g, +2.3 %);
- carga de laboratorio con coma decimal;
- cambio de VAFO a VMI;
- exportación PDF (oficio, 1 página con 4 pacientes) y Excel (hojas Pase, Datos y Laboratorios);
- usuario de solo lectura sin botones de edición;
- vista en celular de 390 px.

## 7. Próximos pasos sugeridos

1. Migrar a Firebase según la sección 4. Es el paso imprescindible antes de cargar datos reales.
2. Agregar service worker para instalar la app como PWA y exportar sin conexión.
3. Sumar gráficos de tendencia (peso, FiO2) en el historial.
4. Si se adjunta el Word "PASE UCIN", alinear las columnas exactamente con el formato actual.
