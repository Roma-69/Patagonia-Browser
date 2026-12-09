const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// La notificación de versión nueva del celu (AvisoVersionNueva.kt) tiene que mirar lo mismo
// que el aviso de adentro de la app (update_check.dart) y quedar bien conectada en Android.
const base = path.join(__dirname, "../mobile/android/app/src/main");
const kotlin = path.join(base, "kotlin/com/patagoniabrowser/patagonia_browser");
const leer = archivo => fs.readFileSync(archivo, "utf8");

test("celu: la notificación consulta la misma lista de versiones que el aviso de la app", () => {
    const aviso = leer(path.join(kotlin, "AvisoVersionNueva.kt"));
    const dart = leer(path.join(__dirname, "../mobile/lib/src/update_check.dart"));
    const url = /https:\/\/api\.github\.com\/repos\/Roma-69\/Patagonia-Browser\/releases\?per_page=30/;
    assert.match(aviso, url);
    assert.match(dart, url);
    assert.match(aviso, /PREFIJO = "movil-v"/);
    assert.match(dart, /mobileTagPrefix = 'movil-v'/);
    // Mismo interruptor de Configuración, sin borradores ni versiones de prueba, un aviso por versión.
    assert.match(aviso, /"flutter\.updateNotices", true/);
    assert.match(leer(path.join(__dirname, "../mobile/lib/src/browser_shell.dart")), /_updateNoticesKey = 'updateNotices'/);
    assert.match(aviso, /optBoolean\("draft"\) \|\| item\.optBoolean\("prerelease"\)/);
    assert.match(aviso, /Actualizacion\.esValida\(url\)/);
    assert.match(aviso, /if \(ultima\.first == yaAvisada\) return null/);
});

test("celu: tocar la notificación baja el APK, y la tarea diaria está registrada en Android", () => {
    const actividad = leer(path.join(kotlin, "MainActivity.kt"));
    const manifiesto = leer(path.join(base, "AndroidManifest.xml"));
    assert.match(actividad, /AvisoVersionNueva\.programar\(this\)/);
    assert.match(actividad, /actualizarDesdeNotificacion\(intent\)[\s\S]*Actualizacion\.instalar\(this, apk\)/);
    assert.match(manifiesto, /android:name="\.AvisoVersionNueva\$Tarea"[\s\S]*?android:permission="android\.permission\.BIND_JOB_SERVICE"/);
    // setPersisted(true) necesita este permiso; sin él Android rechaza la tarea.
    assert.match(manifiesto, /android\.permission\.RECEIVE_BOOT_COMPLETED/);
});
