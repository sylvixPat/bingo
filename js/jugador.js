(async function () {
  const B = window.Bingo;
  const $ = (id) => document.getElementById(id);
  const escapar = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  $("fecha").textContent = B.CFG.evento.fecha;

  const qs = new URLSearchParams(location.search);
  const id = qs.get("t"), k = qs.get("k");
  const fallo = (msg) => { $("cargando").hidden = true; $("error").textContent = msg; $("error").hidden = false; };
  if (!id || !k) return fallo("Escanea el código QR de tu tarjetón impreso para abrirlo aquí.");

  // Para que el tarjetón se vea pase lo que pase, sus números salen del primer lugar que responda:
  // 1) la copia guardada en este celular, 2) cartones.json (publicado con la página),
  // 3) el servidor de Google. El nombre del dueño llega del servidor cuando conteste.
  const idN = String(id).replace(/\D/g, "").padStart(3, "0").slice(-3);
  const lento = setTimeout(() => { $("cargando").textContent = "El servidor está tardando un poco; seguimos intentando…"; }, 6000);
  const servidor = B.store.tarjeton(id, k).catch(() => null);
  let t = B.store.guardado(id, k);
  if (!t) { const cols = await B.cartonEstatico(idN, k); if (cols) t = { id: idN, cols, dueno: undefined, mios: null }; }
  if (!t) {
    const r = await servidor;
    if (!r) { clearTimeout(lento); return fallo("No pudimos abrir tu tarjetón. Revisa tu internet y vuelve a abrir el link."); }
    if (r.error) { clearTimeout(lento); return fallo(r.error); }
    t = r;
  }
  clearTimeout(lento);
  $("cargando").hidden = true;

  const g = B.grilla(t.cols);
  const K_MARCAS = `bingo_marcas_${t.id}`;
  let marcas = (() => { try { return JSON.parse(localStorage.getItem(K_MARCAS)) || { ronda: null, nums: [] }; } catch { return { ronda: null, nums: [] }; } })();
  let estado = { ronda: null, balotas: [] };
  const ultimo = B.store.ultimoEstado();
  if (ultimo) estado = { ronda: ultimo.ronda, balotas: ultimo.balotas || [], ganadores: ultimo.ganadores || [] };
  let vistaBolas = 0;

  // ---------- encabezado y selector de tarjetones del apartamento
  $("contenido").hidden = false;
  $("tab-num").textContent = t.id;
  $("carton-num").textContent = `Tarjetón N.º ${t.id}`;
  function pintarDueno(d, sinRed) {
    $("dueno").className = "dueno";
    if (d) {
      $("dueno").innerHTML = `<b></b><span></span>`;
      const emp = d.tipo === "emprendimiento";
      $("dueno").querySelector("b").textContent = emp ? d.emprendimiento : d.nombre;
      $("dueno").querySelector("span").textContent = emp
        ? `Emprendimiento · ${d.nombre}${d.apto ? " · Apto " + d.apto : ""}`
        : `Apartamento ${d.apto}`;
    } else if (d === undefined) {
      $("dueno").innerHTML = sinRed
        ? "<b>Tu tarjetón está listo para jugar</b><span>No pudimos traer tu nombre por ahora; tu tarjetón funciona igual.</span>"
        : "<b>Tu tarjetón está listo para jugar</b><span>Cargando tus datos…</span>";
    } else {
      $("dueno").className = "dueno sin";
      $("dueno").innerHTML = "<b>Tarjetón aún sin asignar</b><span>Acércate a la mesa de inscripción. Igual puedes jugar con él.</span>";
    }
  }
  function pintarMios(mios, dueno) {
    $("mis").innerHTML = "";
    $("mis-wrap").hidden = !(mios && mios.length > 1);
    if ($("mis-wrap").hidden) return;
    $("mis-tit").textContent = dueno?.tipo === "emprendimiento" ? "Tarjetones de tu emprendimiento" : "Tarjetones de tu apartamento";
    mios.forEach((m) => {
      const a = document.createElement("a");
      a.href = `?t=${m.id}&k=${m.k}`;
      a.textContent = `N.º ${m.id}`;
      if (m.id === t.id) a.className = "on";
      $("mis").appendChild(a);
    });
  }
  pintarDueno(t.dueno);
  pintarMios(t.mios, t.dueno);
  // datos frescos del servidor (dueño y tarjetones del apartamento), sin hacer esperar al jugador
  servidor.then((r) => {
    if (r && !r.error) { pintarDueno(r.dueno); pintarMios(r.mios, r.dueno); }
    else if (t.dueno === undefined) pintarDueno(undefined, true);
  });

  // ---------- tarjetón
  const celdas = [];
  B.LETRAS.split("").forEach((l) => { const d = document.createElement("div"); d.className = "h"; d.textContent = l; $("grilla").appendChild(d); });
  for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {
    const v = g[r][c];
    const d = document.createElement("div");
    if (v === null) {
      d.className = "n libre";
      d.innerHTML = '<img src="img/simbolo.svg" alt="Casilla libre">';
    } else {
      d.className = "n";
      d.textContent = v;
      d.setAttribute("role", "button");
      d.setAttribute("aria-label", `${B.letraDe(v)} ${v}`);
      d.onclick = () => {
        if (B.premioDe(estado, t.id)) return; // ya ganó: tarjetón deshabilitado
        const i = marcas.nums.indexOf(v);
        if (i >= 0) marcas.nums.splice(i, 1); else marcas.nums.push(v);
        if (marcas.ronda == null && estado.ronda) marcas.ronda = estado.ronda.id;
        guardar(); pintar();
      };
    }
    celdas.push({ d, v, r, c });
    $("grilla").appendChild(d);
  }
  const guardar = () => localStorage.setItem(K_MARCAS, JSON.stringify(marcas));

  function pintar() {
    const cant = new Set(estado.balotas);
    const marc = new Set(marcas.nums);
    celdas.forEach(({ d, v }) => {
      if (v === null) return;
      d.classList.toggle("on", marc.has(v));
      d.classList.toggle("cant", cant.has(v));
      d.classList.remove("gana");
      d.setAttribute("aria-pressed", marc.has(v));
    });
    $("conteo").textContent = `${marcas.nums.length} ${marcas.nums.length === 1 ? "marcado" : "marcados"}`;

    // ¿posible bingo? solo cuenta lo marcado que ya fue cantado
    const r = estado.ronda, premio = B.premioDe(estado, t.id);
    document.querySelector(".carton").classList.toggle("ganado", !!premio);
    $("borrar").disabled = !!premio;
    $("carton-ronda").textContent = r ? `${r.nombre} · ${B.MODALIDADES[r.modalidad]?.nombre || ""}` : "";
    $("aviso-bingo").hidden = true;
    if (premio) {
      $("aviso-bingo").innerHTML = `<b>¡Este tarjetón ya ganó!</b><br>Premio: <b>${escapar(premio.premio)}</b> · ${escapar(premio.ronda)}.<br>Ya no participa por más premios en este juego.`;
      $("aviso-bingo").hidden = false;
    } else if (r) {
      const fig = B.cumple(r.modalidad, (rr, cc) => marc.has(g[rr][cc]) && cant.has(g[rr][cc]));
      if (fig) {
        fig.forEach(([rr, cc]) => celdas.find((x) => x.r === rr && x.c === cc).d.classList.add("gana"));
        $("aviso-bingo").innerHTML = `<b>¡Parece que tienes BINGO!</b><br>Grita "¡Bingo!" y muestra el tarjetón N.º ${t.id}.`;
        $("aviso-bingo").hidden = false;
      }
    }

    // aviso de ronda nueva con marcas viejas
    const av = $("aviso-ronda");
    if (r && !premio && marcas.nums.length && marcas.ronda !== null && marcas.ronda !== r.id) {
      av.innerHTML = `Empezó la <b>${escapar(r.nombre)}</b> (${B.MODALIDADES[r.modalidad]?.nombre}). Tu tarjetón tiene marcas de la ronda anterior.
        <div class="fila"><button class="btn prim" id="limpiar-r">Limpiar marcas</button><button class="btn" id="mantener-r">Mantener</button></div>`;
      av.hidden = false;
      $("limpiar-r").onclick = () => { marcas = { ronda: r.id, nums: [] }; guardar(); pintar(); };
      $("mantener-r").onclick = () => { marcas.ronda = r.id; guardar(); pintar(); };
    } else av.hidden = true;
  }

  // ---------- borrar todo con confirmación
  $("borrar").onclick = () => { if (marcas.nums.length) $("modal").hidden = false; };
  $("modal-no").onclick = () => { $("modal").hidden = true; };
  $("modal").onclick = (e) => { if (e.target.id === "modal") $("modal").hidden = true; };
  $("modal-si").onclick = () => { marcas = { ronda: estado.ronda?.id ?? null, nums: [] }; guardar(); pintar(); $("modal").hidden = true; };

  // ---------- tabs
  const tabs = { t: [$("tab-t"), $("panel-t")], j: [$("tab-j"), $("panel-j")] };
  function abrir(cual) {
    Object.entries(tabs).forEach(([n, [b, p]]) => { b.classList.toggle("on", n === cual); b.setAttribute("aria-selected", n === cual); p.hidden = n !== cual; });
    if (cual === "j") { vistaBolas = estado.balotas.length; pintarChip(); }
  }
  $("tab-t").onclick = () => abrir("t");
  $("tab-j").onclick = () => abrir("j");
  function pintarChip() {
    const ult = estado.balotas[estado.balotas.length - 1];
    const nuevas = estado.balotas.length > vistaBolas && $("panel-j").hidden;
    $("tab-bola").hidden = !ult;
    if (ult) $("tab-bola").textContent = B.nombreBola(ult);
    $("tab-bola").style.background = nuevas ? "#f0a500" : "";
  }

  // ---------- juego activo
  const tab = $("tablero");
  const casillas = {};
  B.LETRAS.split("").forEach((l, i) => {
    const h = document.createElement("div"); h.className = "l"; h.textContent = l; tab.appendChild(h);
    for (let n = i * 15 + 1; n <= i * 15 + 15; n++) { const c = document.createElement("div"); c.className = "c"; c.textContent = n; casillas[n] = c; tab.appendChild(c); }
  });
  function pintarJuego() {
    const r = estado.ronda;
    $("ronda").innerHTML = r
      ? `<b>${escapar(r.nombre)} · ${B.MODALIDADES[r.modalidad]?.nombre || r.modalidad}</b>${r.prueba ? ' <span class="chip" style="background:#f0a500;color:#111">prueba</span>' : ""}<small>${B.MODALIDADES[r.modalidad]?.desc || ""}${r.premio ? " · Premio: " + escapar(r.premio) : ""}</small>`
      : "<b>El juego aún no ha empezado</b><small>Aquí verás las balotas en vivo cuando arranque la ronda.</small>";
    const bs = estado.balotas;
    const ult = bs[bs.length - 1];
    $("bola").className = "bola" + (ult ? "" : " vacia");
    $("bola").innerHTML = ult ? `<small>${B.letraDe(ult)}</small><b>${ult}</b>` : "<small>&nbsp;</small><b>–</b>";
    $("conteo-bolas").textContent = bs.length ? `${bs.length} de 75 balotas cantadas · últimas:` : "Aún no han cantado balotas";
    $("ultimas").innerHTML = bs.slice(-8, -1).reverse().map((n) => `<span class="mini">${B.nombreBola(n)}</span>`).join("");
    const set = new Set(bs);
    for (let n = 1; n <= 75; n++) { casillas[n].classList.toggle("si", set.has(n)); casillas[n].classList.toggle("ult", n === ult); }
  }

  // ---------- actualización
  let ultimaVersion = -1;
  async function refrescar() {
    try {
      const e = await B.store.estado();
      $("red").textContent = "";
      if (e.version === ultimaVersion) return;
      ultimaVersion = e.version;
      estado = { ronda: e.ronda, balotas: e.balotas || [], ganadores: e.ganadores || [] };
      pintar(); pintarJuego(); pintarChip();
    } catch {
      $("red").textContent = "Sin conexión con el juego en vivo. Puedes seguir marcando: tus marcas quedan en este celular y las balotas aparecerán cuando vuelva la conexión.";
    }
  }
  // lo último que se vio del juego aparece de inmediato; luego se actualiza
  pintar(); pintarJuego(); pintarChip();
  refrescar();
  B.store.escuchar(refrescar);

  // guarda la página en el celular para que vuelva a abrir aunque falle la red
  if ("serviceWorker" in navigator && B.store.modo === "api") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
