// Lógica compartida: modalidades, cuadrícula y almacenamiento (local o API).
(function () {
  const CFG = window.BINGO_CONFIG;
  const LETRAS = "BINGO";

  const letraDe = (n) => LETRAS[Math.floor((n - 1) / 15)];
  const nombreBola = (n) => `${letraDe(n)}${n}`;

  // cols {B:[5],I:[5],N:[4],G:[5],O:[5]} -> grid[fila][col] (null = casilla libre)
  function grilla(cols) {
    const g = [];
    for (let r = 0; r < 5; r++) {
      g.push(LETRAS.split("").map((l) => {
        if (l === "N") return r === 2 ? null : cols.N[r < 2 ? r : r - 1];
        return cols[l][r];
      }));
    }
    return g;
  }

  const filas = [0, 1, 2, 3, 4];
  const lineas = [
    ...filas.map((r) => filas.map((c) => [r, c])),
    ...filas.map((c) => filas.map((r) => [r, c])),
    filas.map((i) => [i, i]),
    filas.map((i) => [i, 4 - i]),
  ];
  const borde = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) if (r === 0 || r === 4 || c === 0 || c === 4) borde.push([r, c]);
  const todas = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) todas.push([r, c]);

  const MODALIDADES = {
    linea: { nombre: "Línea", desc: "Una fila, columna o diagonal completa", figuras: lineas },
    esquinas: { nombre: "Cuatro esquinas", desc: "Las 4 esquinas del tarjetón", figuras: [[[0, 0], [0, 4], [4, 0], [4, 4]]] },
    x: { nombre: "Letra X", desc: "Las dos diagonales", figuras: [[...lineas[10], ...lineas[11]]] },
    marco: { nombre: "Marco", desc: "Todo el borde del tarjetón", figuras: [borde] },
    t: { nombre: "Letra T", desc: "Fila de arriba y columna N", figuras: [[...lineas[0], ...lineas[7]]] },
    l: { nombre: "Letra L", desc: "Columna B y fila de abajo", figuras: [[...lineas[5], ...lineas[4]]] },
    lleno: { nombre: "Tarjetón lleno", desc: "Todos los números", figuras: [todas] },
  };

  // marcado(r,c) -> bool. Devuelve las celdas de la primera figura completa o null.
  function cumple(modalidad, marcado) {
    const m = MODALIDADES[modalidad];
    if (!m) return null;
    for (const fig of m.figuras) {
      if (fig.every(([r, c]) => (r === 2 && c === 2) || marcado(r, c))) return fig;
    }
    return null;
  }

  // Verificación oficial: usa las balotas cantadas, no lo que la persona marcó.
  function verificar(cols, modalidad, balotas) {
    const g = grilla(cols);
    const set = new Set(balotas);
    const fig = cumple(modalidad, (r, c) => set.has(g[r][c]));
    return { gana: !!fig, celdas: fig || [], grilla: g };
  }

  // Premio vigente de un tarjetón en este juego (o null). Con premio queda deshabilitado: no puede
  // ganar otra vez hasta "Reiniciar juego". Los de rondas de prueba se liberan al iniciar otra ronda.
  const premioDe = (estado, id) => (estado.ganadores || []).find((x) => x.t === id) || null;

  const normApto = (s) => String(s || "").toUpperCase().replace(/\s+/g, "").replace(/^(APTO?|APARTAMENTO)\.?/, "");
  // Grupo al que pertenece un tarjetón: el apartamento, o el emprendimiento.
  const grupoDe = (d) => d.grupo || (d.tipo === "emprendimiento" ? "EMP:" + normApto(d.emprendimiento) : normApto(d.apto));
  const publico = (d) => d && { nombre: d.nombre, apto: d.apto, tipo: d.tipo || "residente", emprendimiento: d.emprendimiento || "" };

  // ------------------------------------------------------------------ almacenamiento local
  function StoreLocal() {
    const K_ASIG = "bingo_asig", K_EST = "bingo_estado", K_RON = "bingo_rondas", K_GAN = "bingo_ganadores";
    let tarjetones = null;
    const leer = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
    const guardar = (k, v) => localStorage.setItem(k, JSON.stringify(v));
    async function cargar() {
      if (!tarjetones) tarjetones = (await (await fetch("data/tarjetones.json", { cache: "no-store" })).json()).tarjetones;
      return tarjetones;
    }
    const estadoVacio = () => ({ ronda: null, balotas: [], version: 0 });
    // ganadores: registro completo (lo que en la versión publicada es la pestaña "Ganadores" del Sheet)
    const vigentes = (e) => leer(K_GAN, []).filter((x) => x.juego === (e.juego || "") && !x.anulado && (!x.prueba || x.partida === (e.partida || "")));
    const est = () => { const e = leer(K_EST, estadoVacio()); e.ganadores = vigentes(e).map(({ id, t, rondaId, ronda, modalidad, premio, prueba }) => ({ id, t, rondaId, ronda, modalidad, premio, prueba })); return e; };
    const setEst = (e) => { delete e.ganadores; e.version = (e.version || 0) + 1; e.actualizado = Date.now(); guardar(K_EST, e); return est(); };

    return {
      modo: "local",
      guardado: () => null,
      ultimoEstado: () => null,
      async tarjeton(id, k) {
        const ts = await cargar();
        const t = ts.find((x) => x.id === id);
        if (!t || t.k !== k) return { error: "Este link no corresponde a ningún tarjetón." };
        const asig = leer(K_ASIG, {});
        const dueno = asig[id] || null;
        let mios = [{ id: t.id, k: t.k }];
        if (dueno) {
          const gr = grupoDe(dueno);
          mios = ts.filter((x) => asig[x.id] && grupoDe(asig[x.id]) === gr).map((x) => ({ id: x.id, k: x.k }));
        }
        return { id: t.id, cols: t.cols, dueno: publico(dueno), mios };
      },
      async estado() { return est(); },
      escuchar(cb) {
        const f = (e) => { if (e.key === K_EST || e.key === K_ASIG || e.key === K_RON) cb(); };
        window.addEventListener("storage", f);
        const t = setInterval(cb, CFG.refrescoMs);
        return () => { window.removeEventListener("storage", f); clearInterval(t); };
      },
      // ---- acciones del cantador / mesa
      async entrar(pin) { return pin === CFG.pinCantador; },
      async sacarBalota() {
        const e = est();
        const libres = [];
        for (let n = 1; n <= 75; n++) if (!e.balotas.includes(n)) libres.push(n);
        if (!libres.length) return e;
        const a = new Uint32Array(1); crypto.getRandomValues(a);
        e.balotas.push(libres[a[0] % libres.length]);
        return setEst(e);
      },
      async registrarBalota(n) {
        const e = est();
        if (!e.balotas.includes(n)) e.balotas.push(n);
        return setEst(e);
      },
      async deshacer() { const e = est(); e.balotas.pop(); return setEst(e); },
      async iniciarRonda(ronda) { const e = est(); return setEst({ ronda, balotas: [], version: e.version, juego: e.juego || "", partida: String(Date.now()) }); },
      async reiniciarJuego() { return setEst({ ronda: null, balotas: [], version: est().version, juego: String(Date.now()), partida: "" }); },
      async rondas() { return leer(K_RON, null) || CFG.rondas; },
      async guardarRondas(lista) { guardar(K_RON, lista); return lista; },
      async verificar(id) {
        const ts = await cargar();
        const t = ts.find((x) => x.id === String(id).padStart(3, "0"));
        if (!t) return { error: "No existe ese número de tarjetón." };
        const e = est();
        const dueno = leer(K_ASIG, {})[t.id] || null;
        return { id: t.id, cols: t.cols, dueno, estado: e, premiado: premioDe(e, t.id), ...verificar(t.cols, e.ronda?.modalidad, e.balotas) };
      },
      async registrarGanador({ t, premio, partida, cantadas }) {
        const e = est();
        if (!e.ronda || (e.partida || "") !== partida || e.balotas.length < cantadas) return { error: "El juego cambió desde que verificaste. Verifica el tarjetón otra vez." };
        const ya = premioDe(e, t);
        if (ya) return { error: `El tarjetón ${t} ya ganó "${ya.premio}" (${ya.ronda}).` };
        const d = leer(K_ASIG, {})[t] || {};
        const lista = leer(K_GAN, []);
        lista.push({ id: crypto.randomUUID(), fecha: Date.now(), t, premio, rondaId: e.ronda.id, ronda: e.ronda.nombre, modalidad: e.ronda.modalidad, prueba: !!e.ronda.prueba,
          nombre: d.nombre || "", apto: d.apto || "", emprendimiento: d.emprendimiento || "", balotas: e.balotas.length, juego: e.juego || "", partida: e.partida || "" });
        guardar(K_GAN, lista);
        return setEst(est());
      },
      async cambiarGanador(id, cambio) {
        const lista = leer(K_GAN, []), g = lista.find((x) => x.id === id);
        if (!g) return { error: "No se encontró ese registro." };
        Object.assign(g, cambio); guardar(K_GAN, lista);
        return setEst(est());
      },
      async ganadores() { const j = est().juego || ""; return leer(K_GAN, []).filter((x) => x.juego === j && !x.anulado); },
      async asignar(reg) {
        const ts = await cargar();
        const asig = leer(K_ASIG, {});
        const libres = ts.filter((t) => !asig[t.id]);
        if (libres.length < reg.cantidad) return { error: `Solo quedan ${libres.length} tarjetones disponibles.` };
        const dados = libres.slice(0, reg.cantidad);
        const apto = normApto(reg.apto);
        const tipo = reg.tipo || "residente";
        const d = { tipo, nombre: reg.nombre, apto, celular: reg.celular, emprendimiento: reg.emprendimiento || "", cortesia: !!reg.cortesia, fecha: Date.now() };
        d.grupo = grupoDe(d);
        dados.forEach((t) => { asig[t.id] = { ...d }; });
        guardar(K_ASIG, asig);
        return { ok: true, tarjetones: dados.map((t) => ({ id: t.id, k: t.k })), apto };
      },
      async listado() {
        const ts = await cargar();
        const asig = leer(K_ASIG, {});
        return ts.map((t) => ({ id: t.id, k: t.k, dueno: asig[t.id] || null }));
      },
      async cargarTarjetones() { return { error: "En modo local los tarjetones se leen de data/tarjetones.json." }; },
      async reiniciarTodo() { localStorage.removeItem(K_ASIG); localStorage.removeItem(K_EST); localStorage.removeItem(K_GAN); },
    };
  }

  // ------------------------------------------------------------------ red con límite de tiempo
  const LIMITE_MS = 6000, POST_MS = 15000;
  async function conLimite(u, opc, ms) {
    const c = new AbortController(), tm = setTimeout(() => c.abort(), ms);
    try { const r = await fetch(u, { ...opc, signal: c.signal }); if (!r.ok) throw new Error("HTTP " + r.status); return r; }
    finally { clearTimeout(tm); }
  }

  // Huella del tarjetón (igual que tools/cartones.py): permite encontrar sus números en
  // cartones.json sin publicar las claves. Solo quien tiene el link puede calcularla.
  async function huella(id, k) {
    if (!(window.crypto && crypto.subtle)) return null;
    const enc = new TextEncoder();
    const base = await crypto.subtle.importKey("raw", enc.encode(`${id}:${k}`), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(`bingo-turo-2026:${id}`), iterations: 100000 }, base, 128);
    return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  // Números del tarjetón desde el archivo publicado con la página (no depende de Google).
  async function cartonEstatico(id, k) {
    try {
      const [datos, h] = await Promise.all([conLimite("cartones.json", {}, LIMITE_MS).then((r) => r.json()), huella(id, k)]);
      const s = h && datos.c[h];
      if (!s) return null;
      const [b, i, n, g, o] = s.split("|").map((x) => x.split(",").map(Number));
      return { B: b, I: i, N: n, G: g, O: o };
    } catch { return null; }
  }

  // ------------------------------------------------------------------ almacenamiento API (Apps Script)
  // Servidor: apps-script/Codigo.gs
  function StoreApi() {
    const url = CFG.apiUrl;
    let pin = sessionStorage.getItem("bingo_pin") || "";
    // Apps Script a veces deja una lectura colgada: cada intento espera máximo 6 s y se reintenta.
    const get = async (params, intentos = 3) => {
      if (!url) throw new Error("sin servidor");
      for (let i = 1; ; i++) {
        try { return await (await conLimite(`${url}?${new URLSearchParams(params)}`, {}, LIMITE_MS)).json(); }
        catch (e) { if (i >= intentos) throw e; }
      }
    };
    const leer = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
    const guardar = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
    // Las escrituras NO se reintentan solas (repetir "sacar balota" sacaría dos). Si el servidor no
    // contesta a tiempo se avisa, para revisar el tablero antes de intentar de nuevo.
    const post = async (body) => {
      if (!url) return { error: "Falta la URL de Apps Script en config.js." };
      try {
        // text/plain evita el "preflight" CORS que Apps Script no responde
        return await (await conLimite(url, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ ...body, pin }) }, POST_MS)).json();
      } catch {
        return { error: "El servidor no respondió a tiempo. Revisa si el cambio quedó hecho (tablero o listado) antes de intentar de nuevo.", sinRespuesta: true };
      }
    };
    return {
      modo: "api",
      // copia guardada en este celular de la última respuesta del servidor
      guardado: (id, k) => { const g = leer(`bingo_tj_${id}_${k}`); return g && g.cols ? g : null; },
      async tarjeton(id, k) {
        const r = await get({ accion: "tarjeton", t: id, k });
        if (r && !r.error) guardar(`bingo_tj_${id}_${k}`, r);
        return r;
      },
      async estado() { const e = await get({ accion: "estado" }, 1); if (e && !e.error) guardar("bingo_ultimo_estado", e); return e; },
      ultimoEstado: () => leer("bingo_ultimo_estado"),
      // consulta cada pocos segundos solo mientras la página está a la vista
      escuchar(cb) {
        const t = setInterval(() => { if (!document.hidden) cb(); }, CFG.refrescoMs + Math.random() * 2000);
        const v = () => { if (!document.hidden) cb(); };
        document.addEventListener("visibilitychange", v);
        return () => { clearInterval(t); document.removeEventListener("visibilitychange", v); };
      },
      // true = clave correcta, false = incorrecta, null = el servidor no respondió
      async entrar(p) { pin = p; const r = await post({ accion: "entrar" }); if (r.ok) sessionStorage.setItem("bingo_pin", p); return r.ok ? true : r.sinRespuesta ? null : false; },
      sacarBalota: () => post({ accion: "sacar" }),
      registrarBalota: (n) => post({ accion: "registrar", n }),
      deshacer: () => post({ accion: "deshacer" }),
      iniciarRonda: (ronda) => post({ accion: "ronda", ronda }),
      reiniciarJuego: () => post({ accion: "reiniciar" }),
      // sin conexión: la última lista de rondas que se vio en este equipo
      async rondas() {
        try { const r = await get({ accion: "rondas" }); if (Array.isArray(r)) { guardar("bingo_ultimas_rondas", r); return r; } } catch {}
        return leer("bingo_ultimas_rondas") || CFG.rondas;
      },
      guardarRondas: (lista) => post({ accion: "guardarRondas", lista }),
      async verificar(id) {
        const r = await post({ accion: "verificar", t: String(id).padStart(3, "0") });
        if (r.error) return r;
        let e;
        try { e = await get({ accion: "estado" }); } catch { return { error: "No se pudieron leer las balotas cantadas. Intenta de nuevo." }; }
        return { ...r, estado: e, premiado: premioDe(e, r.id), ...verificar(r.cols, e.ronda?.modalidad, e.balotas) };
      },
      registrarGanador: (g) => post({ accion: "ganador", ...g }),
      cambiarGanador: (id, cambio) => post({ accion: "cambiarGanador", id, ...cambio }),
      ganadores: () => post({ accion: "ganadores" }),
      asignar: (reg) => post({ accion: "asignar", reg }),
      listado: () => post({ accion: "listado" }),
      cargarTarjetones: (tarjetones) => post({ accion: "cargarTarjetones", tarjetones }),
    };
  }

  window.Bingo = {
    CFG, LETRAS, MODALIDADES, letraDe, nombreBola, grilla, cumple, verificar, premioDe, normApto, grupoDe, huella, cartonEstatico,
    store: CFG.modo === "api" ? StoreApi() : StoreLocal(),
    fmtPesos: (n) => "$" + Number(n).toLocaleString("es-CO"),
  };
})();
