(function () {
  const B = window.Bingo, S = B.store;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  $("modo").textContent = S.modo === "local" ? "Modo local (pruebas)" : "En vivo";

  // confirmación genérica
  function confirmar(titulo, texto, peligro, soloAviso) {
    return new Promise((res) => {
      $("m-t").textContent = titulo; $("m-p").textContent = texto;
      $("m-si").className = "btn " + (peligro ? "peligro lleno" : "prim");
      $("m-si").textContent = soloAviso ? "Entendido" : "Confirmar";
      $("m-no").hidden = !!soloAviso;
      $("modal").hidden = false;
      const fin = (v) => { $("modal").hidden = true; res(v); };
      $("m-si").onclick = () => fin(true); $("m-no").onclick = () => fin(false);
    });
  }
  const aviso = (t, p) => confirmar(t, p, false, true);
  // muestra el error de una acción del servidor (p. ej. no respondió a tiempo); true si falló
  const falla = (r) => { if (r && r.error) { aviso("No se pudo completar", r.error); return true; } return false; };

  // mini figura 5x5 de una modalidad
  function figura(mod) {
    const f = new Set((B.MODALIDADES[mod]?.figuras[0] || []).map(([r, c]) => `${r}${c}`));
    let h = '<span class="fig" aria-hidden="true">';
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) h += `<i class="${r === 2 && c === 2 ? "f" : f.has(`${r}${c}`) ? "s" : ""}"></i>`;
    return h + "</span>";
  }

  // ---------- login
  // evita armar el panel dos veces si se pulsa Entrar (o Enter) varias veces mientras responde el servidor
  let entrando = false, iniciado = false;
  async function entrar() {
    if (entrando || iniciado) return;
    entrando = true; $("entrar").disabled = true; $("pin-err").hidden = true;
    try {
      const ok = await S.entrar($("pin").value);
      if (ok) { iniciado = true; $("login").hidden = true; $("admin").hidden = false; iniciar(); }
      else { $("pin-err").textContent = ok === null ? "El servidor no respondió. Intenta de nuevo en unos segundos." : "Clave incorrecta."; $("pin-err").hidden = false; }
    } catch { $("pin-err").textContent = "Sin conexión. Intenta de nuevo."; $("pin-err").hidden = false; }
    finally { entrando = false; $("entrar").disabled = false; }
  }
  $("entrar").onclick = entrar;
  $("pin").onkeydown = (e) => { if (e.key === "Enter") entrar(); };

  // ---------- pestañas
  let panel = "cantar";
  document.querySelectorAll(".atabs button").forEach((b) => b.onclick = async () => {
    if (panel === "juegos" && sucio && !await confirmar("Hay cambios sin guardar", "Si sales de Juegos y premios se pierden los cambios de las rondas.", true)) return;
    if (panel === "juegos" && sucio) { sucio = false; await cargarRondas(); }
    panel = b.dataset.p;
    document.querySelectorAll(".atabs button").forEach((x) => x.classList.toggle("on", x === b));
    document.querySelectorAll("[data-panel]").forEach((p) => p.hidden = p.dataset.panel !== panel);
    if (panel === "lista") lista();
    if (panel === "juegos") pintarRondas();
    if (panel === "ganadores") ganadores();
  });

  let estado = { ronda: null, balotas: [] };
  let rondas = [];
  let modo = "digital";

  async function iniciar() {
    const tab = $("a-tablero");
    tab.innerHTML = "";
    B.LETRAS.split("").forEach((l, i) => {
      const h = document.createElement("div"); h.className = "l"; h.textContent = l; tab.appendChild(h);
      for (let n = i * 15 + 1; n <= i * 15 + 15; n++) {
        const c = document.createElement("div"); c.className = "c"; c.textContent = n; c.dataset.n = n;
        c.onclick = () => manual(n);
        tab.appendChild(c);
      }
    });
    $("j-modos").innerHTML = Object.entries(B.MODALIDADES).map(([k, m]) =>
      `<div>${figura(k)}<span><b>${m.nombre}</b>${m.desc}</span></div>`).join("");
    $("mesa-nota").textContent = S.modo === "local"
      ? "Prueba local: simula lo que hará el Google Form + la columna Pago Aprobado."
      : "Los residentes se inscriben por el Google Form. Usa esto para emprendimientos o para quien no pueda llenarlo.";
    $("reset").hidden = S.modo !== "local";
    await cargarRondas();
    refrescar();
    S.escuchar(refrescar);
  }

  // ---------- rondas (Juegos y premios)
  let sucio = false;
  async function cargarRondas() {
    rondas = JSON.parse(JSON.stringify(await S.rondas()));
    pintarSelector();
    if (panel === "juegos") pintarRondas();
  }
  function pintarSelector() {
    const sel = $("sel-ronda"), prev = sel.value;
    sel.innerHTML = rondas.map((r) =>
      `<option value="${esc(r.id)}">${esc(r.nombre)} · ${B.MODALIDADES[r.modalidad]?.nombre || "?"} · ${esc(r.premio)}${r.prueba ? " (prueba)" : ""}</option>`).join("");
    if (rondas.some((r) => r.id === prev)) sel.value = prev;
  }
  function marcarSucio(v = true) {
    sucio = v;
    $("j-estado").textContent = v ? "Cambios sin guardar" : "";
  }
  function pintarRondas() {
    const opciones = Object.entries(B.MODALIDADES).map(([k, m]) => `<option value="${k}">${m.nombre}</option>`).join("");
    $("j-tabla").innerHTML = "<tr><th>#</th><th>Nombre</th><th>Modalidad</th><th></th><th>Premio</th><th>Prueba</th><th></th></tr>" +
      rondas.map((r, i) => `<tr class="${r.prueba ? "es-prueba" : ""}" data-i="${i}">
        <td>${i + 1}</td>
        <td><input type="text" data-k="nombre" value="${esc(r.nombre)}" aria-label="Nombre de la ronda"></td>
        <td><select data-k="modalidad" aria-label="Modalidad">${opciones}</select></td>
        <td>${figura(r.modalidad)}</td>
        <td><input type="text" data-k="premio" value="${esc(r.premio)}" placeholder="Ej. Ancheta navideña" aria-label="Premio"></td>
        <td style="text-align:center"><input type="checkbox" data-k="prueba" ${r.prueba ? "checked" : ""} aria-label="Ronda de prueba"></td>
        <td style="white-space:nowrap">
          <button class="mini-btn" data-a="up" aria-label="Subir" ${i === 0 ? "disabled" : ""}>↑</button>
          <button class="mini-btn" data-a="down" aria-label="Bajar" ${i === rondas.length - 1 ? "disabled" : ""}>↓</button>
          <button class="mini-btn x" data-a="del" aria-label="Eliminar">✕</button>
        </td></tr>`).join("");
    $("j-tabla").querySelectorAll("tr[data-i]").forEach((tr) => {
      const i = +tr.dataset.i;
      tr.querySelector("select").value = rondas[i].modalidad;
      tr.querySelectorAll("[data-k]").forEach((el) => {
        const ev = el.tagName === "SELECT" || el.type === "checkbox" ? "change" : "input";
        el.addEventListener(ev, () => {
          rondas[i][el.dataset.k] = el.type === "checkbox" ? el.checked : el.value;
          marcarSucio();
          if (ev === "change") pintarRondas();
        });
      });
      tr.querySelectorAll("[data-a]").forEach((b) => b.onclick = async () => {
        if (b.dataset.a === "del") {
          if (!await confirmar(`¿Eliminar "${rondas[i].nombre}"?`, "Se quita de la lista al guardar los cambios.", true)) return;
          rondas.splice(i, 1);
        } else {
          const j = b.dataset.a === "up" ? i - 1 : i + 1;
          [rondas[i], rondas[j]] = [rondas[j], rondas[i]];
        }
        marcarSucio(); pintarRondas();
      });
    });
  }
  const nuevoId = () => "r" + Date.now().toString(36) + Math.floor(Math.random() * 100);
  $("j-agregar").onclick = () => {
    const n = rondas.filter((r) => !r.prueba).length + 1;
    rondas.push({ id: nuevoId(), nombre: `Ronda ${n}`, modalidad: "linea", premio: "", prueba: false });
    marcarSucio(); pintarRondas();
  };
  $("j-prueba").onclick = () => {
    const n = rondas.filter((r) => r.prueba).length;
    rondas.unshift(
      { id: nuevoId() + "a", nombre: `Prueba ${n + 1}`, modalidad: "linea", premio: "Sin premio", prueba: true },
      { id: nuevoId() + "b", nombre: `Prueba ${n + 2}`, modalidad: "esquinas", premio: "Sin premio", prueba: true });
    marcarSucio(); pintarRondas();
  };
  $("j-descartar").onclick = async () => { if (!sucio) return; marcarSucio(false); await cargarRondas(); pintarRondas(); };
  $("j-guardar").onclick = async () => {
    const err = !rondas.length ? "Debe haber al menos una ronda."
      : rondas.find((r) => !r.nombre.trim()) ? "Todas las rondas necesitan nombre."
      : rondas.find((r) => !r.premio.trim()) ? `Falta el premio de "${rondas.find((r) => !r.premio.trim()).nombre}" (puedes poner "Por definir").` : "";
    $("j-err").hidden = !err; $("j-err").textContent = err;
    if (err) return;
    rondas.forEach((r) => { r.nombre = r.nombre.trim(); r.premio = r.premio.trim(); });
    if (falla(await S.guardarRondas(rondas))) return;
    marcarSucio(false);
    pintarSelector();
    $("j-estado").textContent = "Guardado";
  };

  // ---------- estado del juego
  async function refrescar() {
    try { estado = await S.estado(); $("a-red").hidden = true; }
    catch { $("a-red").hidden = false; $("sacar").disabled = !estado.ronda; return; }
    if (!sucio && panel !== "juegos") { const rs = await S.rondas(); if (JSON.stringify(rs) !== JSON.stringify(rondas)) { rondas = JSON.parse(JSON.stringify(rs)); pintarSelector(); } }
    const r = estado.ronda, bs = estado.balotas || [];
    $("ronda-actual").innerHTML = r
      ? `En juego: <b>${esc(r.nombre)} · ${B.MODALIDADES[r.modalidad]?.nombre}</b> · Premio: ${esc(r.premio)}${r.prueba ? ' <span class="chip" style="background:#f0a500;color:#111;border-radius:8px;padding:1px 6px;font-size:12px">prueba</span>' : ""}`
      : "Ninguna ronda iniciada.";
    const gs = r ? (estado.ganadores || []).filter((g) => g.rondaId === r.id) : [];
    $("ronda-ganadores").textContent = gs.length ? "Ya ganaron en esta ronda: " + gs.map((g) => `N.º ${g.t} (${g.premio})`).join(", ") : "";
    const ult = bs[bs.length - 1];
    $("a-bola").className = "bola" + (ult ? "" : " vacia");
    $("a-bola").innerHTML = ult ? `<small>${B.letraDe(ult)}</small><b>${ult}</b>` : "<small>&nbsp;</small><b>–</b>";
    $("a-conteo").textContent = `${bs.length} de 75 cantadas`;
    const set = new Set(bs);
    document.querySelectorAll("#a-tablero .c").forEach((c) => {
      const n = +c.dataset.n; c.classList.toggle("si", set.has(n)); c.classList.toggle("ult", n === ult);
    });
    $("sacar").disabled = !r || bs.length >= 75;
    $("deshacer").disabled = !bs.length;
    $("reiniciar").disabled = !r && !bs.length;
  }

  // ---------- cantar
  document.querySelectorAll("#seg-modo button").forEach((b) => b.onclick = () => {
    modo = b.dataset.m;
    document.querySelectorAll("#seg-modo button").forEach((x) => x.classList.toggle("on", x === b));
    $("m-digital").hidden = modo !== "digital"; $("m-manual").hidden = modo !== "manual";
    $("a-tablero").classList.toggle("toca", modo === "manual");
  });
  $("iniciar").onclick = async () => {
    const r = rondas.find((x) => x.id === $("sel-ronda").value);
    if (!r) return;
    const txt = estado.balotas.length ? "Se borran las balotas cantadas de la ronda actual." : "Los jugadores verán la nueva ronda en su celular.";
    if (await confirmar(`¿Iniciar ${r.nombre}?`, `${B.MODALIDADES[r.modalidad].nombre} · ${r.premio}. ${txt}`, estado.balotas.length > 0)) {
      falla(await S.iniciarRonda({ ...r })); refrescar();
    }
  };
  $("reiniciar").onclick = async () => {
    if (await confirmar("¿Reiniciar el juego?", "Se termina la ronda actual y se borran todas las balotas cantadas. Todos los tarjetones quedan habilitados de nuevo y la lista de ganadores empieza en blanco. Las asignaciones de tarjetones no se tocan.", true)) {
      falla(await S.reiniciarJuego()); refrescar();
    }
  };
  $("sacar").onclick = async () => { $("sacar").disabled = true; falla(await S.sacarBalota()); await refrescar(); };
  async function manual(n) {
    if (modo !== "manual") return;
    if (!estado.ronda) return aviso("Primero inicia una ronda", "Elige la ronda arriba y pulsa Iniciar ronda.");
    if (estado.balotas.includes(n)) return;
    if (await confirmar(`¿Registrar ${B.nombreBola(n)}?`, "Confirma el número que salió de la tómbola.")) { falla(await S.registrarBalota(n)); refrescar(); }
  }
  $("deshacer").onclick = async () => {
    const ult = estado.balotas[estado.balotas.length - 1];
    if (ult && await confirmar(`¿Deshacer ${B.nombreBola(ult)}?`, "Se quita la última balota registrada.", true)) { falla(await S.deshacer()); refrescar(); }
  };

  // ---------- verificar
  const quienEs = (d) => !d ? "Tarjetón sin asignar"
    : d.tipo === "emprendimiento" ? `${esc(d.emprendimiento)} (emprendimiento) · ${esc(d.nombre)}`
    : `${esc(d.nombre)} · Apto ${esc(d.apto)}`;
  async function verificar() {
    const n = $("v-num").value.trim();
    if (!/^\d{1,3}$/.test(n)) { $("v-res").innerHTML = '<p class="aviso rojo">Escribe el número del tarjetón.</p>'; return; }
    const v = await S.verificar(n);
    if (v.error) { $("v-res").innerHTML = `<p class="aviso rojo">${esc(v.error)}</p>`; return; }
    // ronda y balotas con las que se hizo esta verificación (no las de la pantalla, que pueden ir atrasadas)
    const e = v.estado, ronda = e.ronda, g = v.premiado;
    const set = new Set(e.balotas);
    const gana = new Set(v.celdas.map(([r, c]) => `${r}${c}`));
    let h = '<div class="carton" style="margin-top:12px"><div class="grilla">' + B.LETRAS.split("").map((l) => `<div class="h">${l}</div>`).join("");
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
      const x = v.grilla[r][c];
      h += x === null ? '<div class="n libre"><img src="img/simbolo.svg" alt="Casilla libre"></div>'
        : `<div class="n ${set.has(x) ? "on" : ""} ${gana.has(`${r}${c}`) ? "gana" : ""}">${x}</div>`;
    }
    h += "</div></div>";
    const mod = ronda ? `${esc(ronda.nombre)} · ${B.MODALIDADES[ronda.modalidad].nombre}` : "sin ronda activa";
    const msg = g
      ? `<div class="aviso amarillo"><b>Tarjetón deshabilitado: ya ganó</b> · N.º ${v.id} · ${quienEs(v.dueno)}<br>Premio: <b>${esc(g.premio)}</b> en ${esc(g.ronda)} · ${esc(modNombre(g.modalidad))}. No puede ganar otra vez en este juego.</div>`
      : v.gana
      ? `<div class="aviso verde"><b>✔ BINGO válido</b> · Tarjetón N.º ${v.id} · ${quienEs(v.dueno)}<br>Cumple: ${mod}</div>`
      : `<div class="aviso rojo"><b>✘ Todavía no</b> · Tarjetón N.º ${v.id} · ${quienEs(v.dueno)}<br>No completa ${mod} con las balotas cantadas.</div>`;
    const form = v.gana && !g ? `<form id="v-premio" style="margin-top:10px">
        <label class="campo">Premio que ganó<input id="v-premio-txt" maxlength="120" autocomplete="off" placeholder="Ej. Ancheta navideña"></label>
        <p id="v-premio-err" style="color:var(--peligro);font-size:13px" hidden></p>
        <button class="btn prim" id="v-premio-btn">Registrar premio</button>
      </form>` : "";
    $("v-res").innerHTML = msg + form + h + '<p style="font-size:12px;color:var(--gris)">Azul = número ya cantado. Borde amarillo = figura ganadora.</p>';
    if (!form) return;
    // sugiere el premio de la ronda solo para el primer ganador
    const yaDado = (e.ganadores || []).some((x) => x.rondaId === ronda.id);
    if (!yaDado && !/^(por definir|sin premio)$/i.test(ronda.premio || "")) $("v-premio-txt").value = ronda.premio || "";
    $("v-premio").onsubmit = async (ev) => {
      ev.preventDefault();
      const premio = $("v-premio-txt").value.trim(), btn = $("v-premio-btn"), err = $("v-premio-err");
      err.hidden = !!premio; err.textContent = "Escribe el premio que ganó.";
      if (!premio || btn.disabled) return;
      btn.disabled = true; btn.textContent = "Registrando…";
      const r = await S.registrarGanador({ t: v.id, premio, partida: e.partida || "", cantadas: e.balotas.length });
      if (r.error) { btn.disabled = false; btn.textContent = "Registrar premio"; err.textContent = r.error; err.hidden = false; return; }
      $("v-num").value = "";
      $("v-res").innerHTML = `<div class="aviso verde"><b>✔ Premio registrado</b> · Tarjetón N.º ${v.id} · ${quienEs(v.dueno)}<br>${esc(premio)} · ${mod}</div>
        <p style="font-size:14px;color:var(--gris)">Ese tarjetón quedó deshabilitado. La ronda sigue abierta: puedes verificar otro tarjetón o seguir cantando balotas.</p>`;
      refrescar();
    };
  }
  const modNombre = (m) => B.MODALIDADES[m]?.nombre || m;

  // ---------- ganadores
  async function ganadores() {
    const gs = await S.ganadores();
    if (!Array.isArray(gs)) { $("g-tabla").innerHTML = `<tr><td>${esc(gs.error || "No se pudo leer la lista.")}</td></tr>`; return; }
    if (!gs.length) { $("g-tabla").innerHTML = '<tr><td style="color:var(--gris)">Aún no hay premios registrados. Se agregan al verificar un bingo válido.</td></tr>'; return; }
    $("g-tabla").innerHTML = "<tr><th>Hora</th><th>Ronda</th><th>Modalidad</th><th>Tarjetón</th><th>Ganador</th><th>Premio</th><th></th></tr>" +
      gs.map((g, i) => `<tr data-i="${i}"><td>${new Date(g.fecha).toLocaleTimeString("es-CO", { hour: "numeric", minute: "2-digit" })}</td>
        <td>${esc(g.ronda)}${g.prueba ? " (prueba)" : ""}</td><td>${esc(modNombre(g.modalidad))}</td><td>${esc(g.t)}</td>
        <td>${g.emprendimiento ? `${esc(g.emprendimiento)} (${esc(g.nombre)})` : g.nombre ? `${esc(g.nombre)} · Apto ${esc(g.apto)}` : "Sin asignar"}</td>
        <td><input type="text" maxlength="120" value="${esc(g.premio)}" aria-label="Premio del tarjetón ${esc(g.t)}" style="width:100%;min-width:130px;padding:7px 8px;font-size:14px;border:1px solid var(--borde);border-radius:8px"></td>
        <td style="white-space:nowrap"><button class="mini-btn" data-a="guardar" disabled>Guardar</button> <button class="mini-btn x" data-a="anular">Anular</button></td></tr>`).join("");
    $("g-tabla").querySelectorAll("tr[data-i]").forEach((tr) => {
      const g = gs[+tr.dataset.i], inp = tr.querySelector("input"), bg = tr.querySelector('[data-a="guardar"]');
      inp.oninput = () => { bg.disabled = !inp.value.trim() || inp.value.trim() === g.premio; };
      bg.onclick = async () => { bg.disabled = true; if (falla(await S.cambiarGanador(g.id, { premio: inp.value.trim() }))) { bg.disabled = false; return; } await refrescar(); ganadores(); };
      tr.querySelector('[data-a="anular"]').onclick = async () => {
        if (!await confirmar(`¿Anular el premio del tarjetón ${g.t}?`, `"${g.premio}" en ${g.ronda}. El tarjetón vuelve a quedar habilitado para ganar.`, true)) return;
        falla(await S.cambiarGanador(g.id, { anulado: true })); await refrescar(); ganadores();
      };
    });
  }
  $("v-btn").onclick = verificar;
  $("v-num").onkeydown = (e) => { if (e.key === "Enter") verificar(); };

  // ---------- mesa
  let tipo = "residente";
  document.querySelectorAll("#r-tipo button").forEach((b) => b.onclick = () => {
    tipo = b.dataset.t;
    document.querySelectorAll("#r-tipo button").forEach((x) => x.classList.toggle("on", x === b));
    const emp = tipo === "emprendimiento";
    $("r-emp-w").hidden = !emp; $("r-cort-w").hidden = !emp;
    $("r-nombre-l").textContent = emp ? "Responsable" : "Nombre completo";
    $("r-apto").placeholder = emp ? "Opcional" : "ej. 507";
  });
  $("r-btn").onclick = async () => {
    const emp = tipo === "emprendimiento";
    const reg = { tipo, emprendimiento: emp ? $("r-emp").value.trim() : "", nombre: $("r-nombre").value.trim(), apto: $("r-apto").value.trim(), celular: $("r-cel").value.trim(), cantidad: +$("r-cant").value, cortesia: emp && $("r-cort").checked };
    const sinApto = emp && !reg.apto;
    const err = emp && !reg.emprendimiento ? "Falta el nombre del emprendimiento."
      : !reg.nombre ? (emp ? "Falta el responsable." : "Falta el nombre.")
      : !sinApto && !/^\d{3,4}$/.test(reg.apto) ? "Revisa el apartamento (ej. 507)."
      : !/^3\d{9}$/.test(reg.celular) ? "El celular debe tener 10 dígitos y empezar por 3."
      : !(reg.cantidad >= 1 && reg.cantidad <= 10) ? "Entre 1 y 10 tarjetones." : "";
    $("r-err").hidden = !err; $("r-err").textContent = err;
    if (err) return;
    const total = reg.cortesia ? "Cortesía" : B.fmtPesos(reg.cantidad * B.CFG.evento.precio);
    const quien = emp ? `${reg.emprendimiento} (${reg.nombre})` : `${reg.nombre} · Apto ${reg.apto}`;
    if (!await confirmar(reg.cortesia ? "¿Asignar de cortesía?" : "¿Pago recibido?", `${quien} · ${reg.cantidad} tarjetón(es) · ${total}`)) return;
    const r = await S.asignar(reg);
    if (r.error) { $("r-err").hidden = false; $("r-err").textContent = r.error; return; }
    const base = location.href.replace(/admin\.html.*$/, "");
    $("entregar").innerHTML = `<div class="entregar">Entregar: ${r.tarjetones.map((t) => "N.º " + t.id).join(", ")}</div>
      <p>${esc(quien)} · ${total}</p>
      <p style="font-size:13px">Links (para enviar por WhatsApp si lo pide):</p>
      ${r.tarjetones.map((t) => `<p style="font-size:13px;word-break:break-all"><a href="${base}?t=${t.id}&k=${t.k}" target="_blank">${base}?t=${t.id}&k=${t.k}</a></p>`).join("")}`;
    ["r-emp", "r-nombre", "r-apto", "r-cel"].forEach((i) => $(i).value = ""); $("r-cant").value = 1;
  };

  // ---------- lista
  async function lista() {
    const ts = await S.listado();
    if (!Array.isArray(ts)) { $("l-res").innerHTML = `<div class="aviso rojo">${esc(ts.error || "No se pudo leer el listado.")}</div>`; return; }
    $("l-cargar").hidden = S.modo === "local" || ts.length > 0;
    const asig = ts.filter((t) => t.dueno);
    const pagos = asig.filter((t) => !t.dueno.cortesia);
    const grupos = new Set(asig.filter((t) => t.dueno.tipo !== "emprendimiento").map((t) => B.grupoDe(t.dueno)));
    const emps = new Set(asig.filter((t) => t.dueno.tipo === "emprendimiento").map((t) => B.grupoDe(t.dueno)));
    $("l-res").innerHTML = [["Impresos", ts.length], ["Asignados", asig.length], ["Disponibles", ts.length - asig.length], ["Apartamentos", grupos.size], ["Emprendimientos", emps.size], ["Cortesías", asig.length - pagos.length], ["Recaudo", B.fmtPesos(pagos.length * B.CFG.evento.precio)]]
      .map(([a, b]) => `<div style="background:var(--claro);border-radius:10px;padding:8px 12px"><div style="font-size:12px;color:var(--gris)">${a}</div><b style="font-size:20px;color:var(--navy)">${b}</b></div>`).join("");
    const base = location.href.replace(/admin\.html.*$/, "");
    $("l-tabla").innerHTML = "<tr><th>N.º</th><th>Tipo</th><th>Nombre</th><th>Apto</th><th>Celular</th><th>Valor</th><th>Link</th></tr>" +
      ts.map((t) => {
        const d = t.dueno;
        const tipoTxt = !d ? "" : d.tipo === "emprendimiento" ? "Emprend." : "Residente";
        const nom = !d ? "—" : d.tipo === "emprendimiento" ? `${esc(d.emprendimiento)} (${esc(d.nombre)})` : esc(d.nombre);
        const val = !d ? "" : d.cortesia ? "Cortesía" : B.fmtPesos(B.CFG.evento.precio);
        return `<tr><td>${t.id}</td><td>${tipoTxt}</td><td>${nom}</td><td>${esc(d?.apto || "")}</td><td>${esc(d?.celular || "")}</td><td>${val}</td><td><a href="${base}?t=${t.id}&k=${t.k}" target="_blank">abrir</a></td></tr>`;
      }).join("");
  }
  $("l-archivo").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    $("l-cargar-msg").textContent = "Cargando…";
    let datos;
    try { datos = JSON.parse(await f.text()).tarjetones; } catch { datos = null; }
    if (!Array.isArray(datos) || !datos.length) { $("l-cargar-msg").textContent = "Ese archivo no es tarjetones.json."; return; }
    const r = await S.cargarTarjetones(datos);
    $("l-cargar-msg").textContent = r.error || `Listo: ${r.cargados} tarjetones cargados.`;
    if (!r.error) lista();
  };
  $("reset").onclick = async () => {
    if (await confirmar("¿Borrar datos de prueba?", "Se quitan asignaciones y balotas guardadas en este navegador. Las rondas configuradas se conservan.", true)) { await S.reiniciarTodo(); location.reload(); }
  };
})();
