import { Cyclone, burst, calm } from "./ciclone.js";
import * as sounds from "./suoni.js";

const $ = (id) => document.getElementById(id);
const stage = $("stage"), deck = $("deck"), slider = $("power");
const cyclone = new Cyclone($("ciclone"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let state = JSON.parse($("state").textContent);
let phase = "home"; // home, owner, setup, spin, result
let token = null, owner = null, stopBurst = () => {};

/* ---------- Schede ---------- */
const ruler = document.createElement("canvas").getContext("2d");
/** Il testo più grande che sta in una riga larga `width`, senza superare `max`. */
function fitText(el, width, max, font) {
  ruler.font = font;
  el.style.fontSize = `${Math.min(max, (width * 100) / ruler.measureText(el.textContent).width)}px`;
}
const sizeName = (el, width) => fitText(el, width * 0.86, width * 0.185, "700 100px Barlow, 'Arial Narrow', sans-serif");

function tile(person, tag = "div") {
  const el = document.createElement(tag);
  el.className = "tile"; el.dataset.id = person.id;
  const face = document.createElement("div"), name = document.createElement("div");
  face.className = "face"; name.className = "name"; name.textContent = person.name;
  if (person.photo) {
    const img = new Image(); img.alt = ""; img.src = person.photo; face.append(img);
  } else {
    const initial = document.createElement("span");
    initial.className = "initial"; initial.textContent = [...person.name][0].toUpperCase(); face.append(initial);
  }
  el.append(face, name);
  return el;
}

function status() {
  const people = state.participants.length, left = state.total - state.given;
  if (people < 2) return people ? "Serve almeno un'altra persona per giocare." : "";
  if (state.finished) return "Tutti i regali hanno trovato casa. Buon Natale!";
  const gifts = left === 1 ? "l'ultimo regalo" : `gli ultimi ${left} regali`;
  if (state.round > 1 && state.pool.length === people) return `Tutti di nuovo in gioco per ${gifts}`;
  if (state.pool.length === 1) {
    const last = state.participants.find((p) => p.id === state.pool[0]);
    return `In questo giro resta solo ${last.name}`;
  }
  return `${state.round === 1 ? "Primo giro" : `Giro ${state.round}`}: ancora ${state.pool.length} in gioco`;
}

function render(justWon) {
  $("given").textContent = state.given; $("total").textContent = state.total;
  const people = state.participants.length;
  $("pips").replaceChildren(...Array.from({ length: state.total }, (_, i) => {
    const pip = document.createElement("i");
    pip.classList.toggle("on", i < state.given);
    pip.classList.toggle("cut", i === people && i > 0);
    return pip;
  }));
  $("status").textContent = status();
  $("new").hidden = people < 2; $("add").hidden = people >= 2;
  $("new").disabled = state.finished;
  $("new").textContent = state.finished ? "Regali finiti" : "Nuova estrazione";
  if (!people) {
    const box = document.createElement("div");
    box.className = "empty";
    box.innerHTML = "<h2>Chi gioca?</h2><p>Aggiungi nome e foto di ogni partecipante, poi si estrae.</p>";
    $("board").replaceChildren(box);
    return;
  }
  $("board").replaceChildren(...state.participants.map((p) => {
    const el = tile(p);
    if (!state.finished && !state.pool.includes(p.id)) {
      el.classList.add("out");
      el.classList.toggle("just", p.id === justWon);
    }
    if (p.gifts.length) {
      const won = document.createElement("div");
      won.className = "won"; won.ariaLabel = `Ha vinto: regalo ${p.gifts.join(", ")}`; won.role = "img";
      won.append(...p.gifts.map((n) => Object.assign(document.createElement("b"), { textContent: n })));
      el.append(won);
    }
    return el;
  }));
  layout();
}

// Sceglie quante colonne servono perché le schede siano più grandi possibile.
function layout(tray = $("tray"), board = $("board")) {
  const css = getComputedStyle(tray), n = state.participants.length;
  if (!n) return;
  const w = tray.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight);
  const h = tray.clientHeight - parseFloat(css.paddingTop) - parseFloat(css.paddingBottom);
  const gap = Math.max(10, Math.min(w, h) * 0.024);
  let best = 0;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    best = Math.max(best, Math.min((w - gap * (cols - 1)) / cols, (h - gap * rows) / rows / 1.33));
  }
  best = Math.floor(Math.min(320, Math.max(66, best)) - 0.5);
  board.style.setProperty("--gap", `${gap}px`);
  for (const el of board.children) {
    el.style.setProperty("--w", `${best}px`);
    sizeName(el.querySelector(".name"), best);
  }
}

function layoutStage() {
  if (stage.hidden) return;
  if (phase === "owner") return layout($("owners-tray"), $("owners"));
  const ring = document.querySelector(".ring").getBoundingClientRect();
  cyclone.place(phase === "setup" ? ring : { left: 0, top: 0, width: innerWidth, height: innerHeight });
  const w = Math.floor(Math.min(ring.width * 0.8, (ring.height * 0.9) / 1.33, 420));
  deck.style.setProperty("--w", `${w}px`);
  for (const el of deck.children) {
    el.style.setProperty("--w", `${w}px`);
    sizeName(el.querySelector(".name"), w);
  }
}

/* ---------- Estrazione ---------- */
const POWERS = [[12, "Fiocco di neve"], [32, "Venticello"], [52, "Slitta lanciata"], [72, "Bufera"], [90, "Tormenta"], [101, "Riciclone!"]];
function showPower() {
  const v = +slider.value;
  $("power-name").textContent = POWERS.find(([max]) => v < max)[1];
  // Il cursore è largo 68px: il riempimento segue il suo centro.
  slider.style.setProperty("--p", `calc(34px + (100% - 68px) * ${v / 100})`);
  cyclone.power = v / 100;
}

function show(next) {
  phase = next;
  stage.hidden = next === "home";
  $("home").inert = next !== "home";
  $("setup").hidden = next !== "setup";
  $("picker").hidden = next !== "owner";
  document.querySelector(".ring").hidden = next === "owner";
  $("result").hidden = next === "setup" || next === "owner";
  $("close").style.visibility = next === "setup" || next === "owner" ? "" : "hidden";
  $("close").ariaLabel = next === "setup" ? "Cambia di chi è il regalo" : "Torna alle schede";
  stage.classList.toggle("indietro", next === "setup");
  stage.classList.toggle("gira-schede", next === "spin" || next === "result");
  if (next !== "home") layoutStage();
  if (next === "setup" || next === "spin") cyclone.start();
  else cyclone.clear();
}

function open() {
  stopBurst();
  token = crypto.randomUUID ? crypto.randomUUID() : uuid();
  stage.className = "stage";
  deck.replaceChildren();
  chooseOwner(); keepAwake();
}

function chooseOwner() {
  $("which").textContent = `Regalo ${state.given + 1}`;
  // Se in gioco resta una persona sola, il suo regalo può andare solo a lei:
  // si accetta per l'ultimissimo, altrimenti si parte da quello di un altro.
  const stuck = state.pool.length === 1 && state.given + 1 < state.total ? state.pool[0] : null;
  $("picker-note").hidden = stuck === null;
  $("owners").replaceChildren(...state.participants.map((p) => {
    const el = tile(p, "button");
    el.type = "button";
    if (p.id === stuck) {
      el.disabled = true; el.classList.add("out");
      $("picker-note").textContent = `In questo giro resta solo ${p.name}: il suo regalo si estrae dopo.`;
    }
    el.onclick = () => {
      owner = p;
      $("which").textContent = `Regalo ${state.given + 1} di ${p.name}`;
      $("go").disabled = false; $("go").textContent = "Estrai";
      show("setup"); showPower();
    };
    return el;
  }));
  show("owner");
}

// Fuori da https randomUUID non c'è (per esempio provando l'app in rete locale).
function uuid() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

async function askServer() {
  const body = new FormData();
  body.set("token", token);
  body.set("owner", owner.id);
  body.set("csrfmiddlewaretoken", document.querySelector("[name=csrfmiddlewaretoken]").value);
  const response = await fetch($("app").dataset.draw, { method: "POST", body });
  const data = await response.json();
  if (data.state) state = data.state;
  if (!response.ok) throw Object.assign(new Error(data.error), { known: true });
  return data;
}

// Dal tocco su Estrai allo sbaaam: a caso ogni volta, qualunque sia l'intensità.
const SHORTEST = 6000, LONGEST = 8000;
const PAUSE = calm ? 400 : 900, FALL = calm ? 0 : 320;

/** Quanto resta su ogni scheda. L'intensità decide quante ne passano, non il tempo totale. */
function rhythm(power, total) {
  const fast = calm ? 700 : 260 - power * 205, slow = 850, brake = calm ? 1 : 2 + power * 5;
  const count = Math.round(total / (fast + (slow - fast) / (brake + 1)));
  const delays = Array.from({ length: count }, (_, i) => fast + (slow - fast) * Math.pow(i / (count - 1), brake));
  const scale = total / delays.reduce((a, b) => a + b);
  return delays.map((d) => d * scale);
}

/** Volti da mostrare, in ordine: mai due uguali di fila e mai il vincitore per penultimo. */
function lineup(ids, winner, count) {
  const order = [];
  let bag = [];
  while (order.length < count) {
    if (!bag.length) {
      bag = [...ids];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
    }
    const previous = order.length ? order[order.length - 1] : winner;
    const i = bag.findIndex((id) => id !== previous);
    if (i < 0) { bag = []; continue; }
    order.push(bag.splice(i, 1)[0]);
  }
  return order.reverse(); // costruito dalla fine, così l'ultimo volto non è il vincitore
}

async function extract() {
  const tapped = performance.now();
  const duration = SHORTEST + Math.random() * (LONGEST - SHORTEST);
  sounds.unlock();
  $("go").disabled = true; $("go").textContent = "Si parte…";
  $("close").style.visibility = "hidden"; // da qui il proprietario non si cambia più
  const before = state, power = slider.value / 100;
  let result;
  try {
    result = await askServer();
  } catch (e) {
    if (e.known) { render(); show("home"); $("status").textContent = e.message; return; }
    // Il token resta lo stesso: se il sorteggio era già avvenuto, vale quello.
    $("go").disabled = false; $("go").textContent = "Rete assente, riprova";
    return;
  }
  const people = state.participants;
  const inPlay = people.filter((p) => before.pool.includes(p.id) && p.id !== owner.id);
  const faces = inPlay.length > 1 ? inPlay : people;
  const cards = new Map(people.map((p) => [p.id, tile(p)]));
  deck.replaceChildren(...cards.values());
  $("which").textContent = `Regalo ${result.gift} di ${owner.name}`;
  show("spin");
  await Promise.all([...deck.querySelectorAll("img")].map((img) => img.decode().catch(() => {})));

  // Il tempo perso in rete si recupera qui, senza però bruciare l'animazione.
  let next = performance.now();
  const delays = rhythm(power, Math.max(4000, tapped + duration - PAUSE - FALL - next));
  const ticks = delays.length;
  const order = lineup(faces.map((p) => p.id), result.winner, ticks);
  let shown = null;
  for (let i = 0; i < ticks; i++) {
    const p = i / (ticks - 1), delay = delays[i], brake = Math.min(1, delay / 850);
    const card = cards.get(order[i]);
    shown?.classList.remove("on", "tac");
    card.style.setProperty("--t", `${Math.min(230, delay * 0.8)}ms`);
    card.classList.add("on", "tac");
    shown = card;
    cyclone.power = power * (1 - p) + 0.05;
    sounds.tac(brake);
    navigator.vibrate?.(8 + 22 * brake);
    next += delay; // scadenze assolute: i ritardi dei timer non si sommano
    await wait(next - performance.now());
  }
  stage.classList.add("attesa");
  await wait(PAUSE);
  stage.classList.remove("attesa");

  shown.classList.remove("on", "tac");
  cards.get(result.winner).classList.add("on");
  stage.classList.add("bam");
  await wait(FALL); // la scheda sta cadendo
  sounds.sbam();
  navigator.vibrate?.([90, 40, 160]);
  stage.classList.add("urto", "scritta");
  cyclone.clear();
  const box = deck.getBoundingClientRect();
  stopBurst = burst($("coriandoli"), box.left + box.width / 2, box.top + box.height / 2);
  await wait(550);
  stage.classList.remove("urto");
  await wait(550);

  const winner = people.find((p) => p.id === result.winner);
  $("winner").textContent = winner.name;
  fitText($("winner"), $("result").clientWidth * 0.96, 58, "400 100px Shrikhand, Georgia, serif");
  let prize = `vince il regalo di ${owner.name}`;
  if (state.finished) prize += ". Era l'ultimo: buon Natale!";
  else if (before.round === 1 && state.round === 2) prize += ". Ora tutti di nuovo in gioco!";
  $("prize").textContent = prize;
  stage.classList.add("esito");
  phase = "result";
  $("done").focus({ preventScroll: true });
  $("done").onclick = () => { stopBurst(); render(result.winner); show("home"); $("new").focus({ preventScroll: true }); };
}

// Il tablet non deve spegnersi fra un regalo e l'altro.
let lock = null;
async function keepAwake() {
  if (lock && !lock.released) return;
  try { lock = await navigator.wakeLock?.request("screen"); } catch {}
}

/* ---------- Avvio ---------- */
function showSound() {
  $("sound").setAttribute("aria-pressed", sounds.isOn());
  $("sound").querySelector(".yes").style.display = sounds.isOn() ? "" : "none";
  $("sound").querySelector(".no").style.display = sounds.isOn() ? "none" : "";
}
$("new").onclick = open;
$("go").onclick = extract;
$("close").onclick = () => (phase === "setup" ? chooseOwner() : show("home"));
$("sound").onclick = () => { sounds.toggle(); showSound(); };
slider.oninput = showPower;
addEventListener("keydown", (e) => { if (e.key === "Escape" && $("close").style.visibility !== "hidden" && phase !== "home") $("close").click(); });
addEventListener("resize", () => { layout(); layoutStage(); });
addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
document.addEventListener("visibilitychange", () => { if (lock && !document.hidden) keepAwake(); });
showSound(); render();
document.fonts.load("700 20px Barlow").then(() => layout());
