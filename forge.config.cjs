const path = require("node:path");
const { FusesPlugin } = require("@electron-forge/plugin-fuses");
const { FuseV1Options, FuseVersion } = require("@electron/fuses");
const { incluirEnPaquete } = require("./scripts/package-files.cjs");

module.exports = {
    outDir: "out-oficial",
    packagerConfig: {
        // El hilo del traductor y sus modelos se abren desde fuera del .asar.
        asar: { unpack: "{**/src/main/translator/bergamot/**,**/assets/traductor/**}" },
        executableName: "Patagonia Browser",
        icon: path.join(__dirname, "assets", "patagonia-oficial.ico"),
        download: {
            cacheRoot: path.join(__dirname, ".electron-cache")
        },
        ignore: ruta => !incluirEnPaquete(ruta)
    },
    // Fusibles de Electron: apagan formas de usar el ejecutable de Patagonia para correr
    // código ajeno (como si fuera Node, con NODE_OPTIONS o con el depurador) y hacen que
    // solo arranque el app.asar original, sin tocar.
    plugins: [
        new FusesPlugin({
            version: FuseVersion.V1,
            [FuseV1Options.RunAsNode]: false,
            [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
            [FuseV1Options.EnableNodeCliInspectArguments]: false,
            [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
            [FuseV1Options.OnlyLoadAppFromAsar]: true
        })
    ],
    makers: [
        {
            name: "@electron-forge/maker-squirrel",
            config: {
                name: "PatagoniaBrowser",
                authors: "Patagonia Labs",
                description: "Navegador de escritorio rápido, privado y sencillo.",
                setupExe: "Patagonia-Browser-Setup.exe",
                setupIcon: path.join(__dirname, "assets", "patagonia-oficial.ico")
            }
        }
    ]
};
