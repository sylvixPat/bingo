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

  const normApto = (s) => String(s || "").toUpperCase().replace(/\s+/g, "").replace(/^(APTO?|APARTAMENTO)\.?/, "");
  // Grupo al que pertenece un tarjetón: el apartamento, o el emprendimiento.
  const grupoDe = (d) => d.grupo || (d.tipo === "emprendimiento" ? "EMP:" + normApto(d.emprendimiento) : normApto(d.apto));
  const publico = (d) => d && { nombre: d.nombre, apto: d.apto, tipo: d.tipo || "residente", emprendimiento: d.emprendimiento || "" };

  // ------------------------------------------------------------------ almacenamiento local
  function StoreLocal() {
    const K_ASIG = "bingo_asig", K_EST = "bingo_estado", K_RON = "bingo_rondas";
    let tarjetones = null;
    const leer = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
    const guardar = (k, v) => localStorage.setItem(k, JSON.stringify(v));
    async function cargar() {
      if (!tarjetones) tarjetones = (await (await fetch("data/tarjetones.json", { cache: "no-store" })).json()).tarjetones;
      return tarjetones;
    }
    const estadoVacio = () => ({ ronda: null, balotas: [], version: 0 });
    const est = () => leer(K_EST, estadoVacio());
    const setEst = (e) => { e.version = (e.version || 0) + 1; e.actualizado = Date.now(); guardar(K_EST, e); return e; };

    return {
      modo: "local",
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
      async iniciarRonda(ronda) { return setEst({ ronda, balotas: [], version: est().version }); },
      async reiniciarJuego() { return setEst({ ronda: null, balotas: [], version: est().version }); },
      async rondas() { return leer(K_RON, null) || CFG.rondas; },
      async guardarRondas(lista) { guardar(K_RON, lista); return lista; },
      async verificar(id) {
        const ts = await cargar();
        const t = ts.find((x) => x.id === String(id).padStart(3, "0"));
        if (!t) return { error: "No existe ese número de tarjetón." };
        const e = est();
        const dueno = leer(K_ASIG, {})[t.id] || null;
        return { id: t.id, cols: t.cols, dueno, ...verificar(t.cols, e.ronda?.modalidad, e.balotas) };
      },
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
      async reiniciarTodo() { localStorage.removeItem(K_ASIG); localStorage.removeItem(K_EST); },
    };
  }

  // ------------------------------------------------------------------ almacenamiento API (Apps Script)
  // Servidor: apps-script/Codigo.gs
  function StoreApi() {
    const url = CFG.apiUrl;
    let pin = sessionStorage.getItem("bingo_pin") || "";
    // Apps Script a veces deja una lectura colgada: cada intento tiene límite de tiempo y se reintenta.
    const pedir = async (params, ms) => {
      const c = new AbortController(), tm = setTimeout(() => c.abort(), ms);
      try { return await (await fetch(`${url}?${new URLSearchParams(params)}`, { signal: c.signal })).json(); }
      finally { clearTimeout(tm); }
    };
    const get = async (params, intentos = 3) => {
      if (!url) return { error: "El bingo todavía no está conectado al Google Sheet." };
      for (let i = 1; ; i++) {
        try { return await pedir(params, 8000 + 4000 * i); }
        catch (e) { if (i >= intentos) throw e; }
      }
    };
    // Los números de un tarjetón no cambian: se guardan en el celular para abrir al instante,
    // y se actualizan por detrás (dueño y tarjetones del apartamento).
    const tarjeton = (id, k) => {
      const clave = `bingo_tj_${id}_${k}`;
      let guardado = null;
      try { guardado = JSON.parse(localStorage.getItem(clave)); } catch {}
      const fresco = get({ accion: "tarjeton", t: id, k }).then((r) => {
        if (r && !r.error) try { localStorage.setItem(clave, JSON.stringify(r)); } catch {}
        return r;
      });
      if (guardado && guardado.cols) { fresco.catch(() => {}); return guardado; }
      return fresco;
    };
    // text/plain evita el "preflight" CORS que Apps Script no responde
    const post = async (body) => !url ? { error: "Falta la URL de Apps Script en config.js." } : (await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain" }, body: JSON.stringify({ ...body, pin }) })).json();
    return {
      modo: "api",
      tarjeton,
      estado: () => get({ accion: "estado" }, 1),
      // consulta cada pocos segundos solo mientras la página está a la vista
      escuchar(cb) {
        const t = setInterval(() => { if (!document.hidden) cb(); }, CFG.refrescoMs + Math.random() * 2000);
        const v = () => { if (!document.hidden) cb(); };
        document.addEventListener("visibilitychange", v);
        return () => { clearInterval(t); document.removeEventListener("visibilitychange", v); };
      },
      async entrar(p) { pin = p; const r = await post({ accion: "entrar" }); if (r.ok) sessionStorage.setItem("bingo_pin", p); return !!r.ok; },
      sacarBalota: () => post({ accion: "sacar" }),
      registrarBalota: (n) => post({ accion: "registrar", n }),
      deshacer: () => post({ accion: "deshacer" }),
      iniciarRonda: (ronda) => post({ accion: "ronda", ronda }),
      reiniciarJuego: () => post({ accion: "reiniciar" }),
      async rondas() { const r = await get({ accion: "rondas" }); return Array.isArray(r) ? r : CFG.rondas; },
      guardarRondas: (lista) => post({ accion: "guardarRondas", lista }),
      async verificar(id) {
        const r = await post({ accion: "verificar", t: String(id).padStart(3, "0") });
        if (r.error) return r;
        const e = await get({ accion: "estado" });
        return { ...r, ...verificar(r.cols, e.ronda?.modalidad, e.balotas) };
      },
      asignar: (reg) => post({ accion: "asignar", reg }),
      listado: () => post({ accion: "listado" }),
      cargarTarjetones: (tarjetones) => post({ accion: "cargarTarjetones", tarjetones }),
    };
  }

  window.Bingo = {
    CFG, LETRAS, MODALIDADES, letraDe, nombreBola, grilla, cumple, verificar, normApto, grupoDe,
    store: CFG.modo === "api" ? StoreApi() : StoreLocal(),
    fmtPesos: (n) => "$" + Number(n).toLocaleString("es-CO"),
  };
})();
