// Configuración del Bingo Bazar Turó 2026.
// modo "local": todo vive en este navegador (para construir y probar en el computador).
// modo "api": los datos vienen del Google Sheet vía Apps Script (la página publicada).
// Se elige solo: en localhost es local; publicado en GitHub Pages es api.
const ES_LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
window.BINGO_CONFIG = {
  modo: ES_LOCAL ? "local" : "api",
  apiUrl: "https://script.google.com/macros/s/AKfycbzC5bMKbBPfn9Em5jbqYMb26WlueHZ0Z5r64E_dl3BM4J7OVrf8FgZIW7439e5yRiD8/exec", // app web de Apps Script (Sheet del consejo)
  evento: {
    titulo: "Bingo Bazar Turó 2026",
    fecha: "Domingo 13 de diciembre",
    precio: 10000,
  },
  pinCantador: "1313", // solo para pruebas locales; la clave real está guardada en Apps Script
  refrescoMs: ES_LOCAL ? 4000 : 6000,
  // Rondas por defecto. Se editan desde el panel del comité → "Juegos y premios".
  // Modalidades: linea, esquinas, x, marco, t, l, lleno
  rondas: [
    { id: "p1", nombre: "Prueba 1", modalidad: "linea", premio: "Sin premio", prueba: true },
    { id: "p2", nombre: "Prueba 2", modalidad: "esquinas", premio: "Sin premio", prueba: true },
    { id: "r1", nombre: "Ronda 1", modalidad: "linea", premio: "Por definir" },
    { id: "r2", nombre: "Ronda 2", modalidad: "esquinas", premio: "Por definir" },
    { id: "r3", nombre: "Ronda 3", modalidad: "x", premio: "Por definir" },
    { id: "r4", nombre: "Ronda 4", modalidad: "marco", premio: "Por definir" },
    { id: "r5", nombre: "Ronda 5", modalidad: "lleno", premio: "Por definir" },
  ],
};
