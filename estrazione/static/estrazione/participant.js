// Ritaglio quadrato fatto sul telefono: si manda al server solo la foto pronta.
const canvas = document.getElementById("crop");
const ctx = canvas.getContext("2d");
const zoom = document.getElementById("zoom");
const form = document.getElementById("form");
const field = document.getElementById("photo");
const error = document.getElementById("photo-error");
const SIDE = canvas.width;
let img = null, x = 0, y = 0, ready = false;

function paint() {
  const scale = (SIDE / Math.min(img.naturalWidth, img.naturalHeight)) * zoom.value;
  const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
  x = Math.max(-(w - SIDE) / 2, Math.min((w - SIDE) / 2, x));
  y = Math.max(-(h - SIDE) / 2, Math.min((h - SIDE) / 2, y));
  ctx.drawImage(img, (SIDE - w) / 2 + x, (SIDE - h) / 2 + y, w, h);
}

// Lo zoom tiene fermo il centro dell'inquadratura.
let last = 1;
function rescale() {
  const value = +zoom.value;
  x *= value / last; y *= value / last; last = value;
  paint();
}
zoom.addEventListener("input", rescale);

for (const input of document.querySelectorAll("[data-pick]")) {
  input.addEventListener("change", () => {
    const file = input.files[0];
    if (!file) return;
    const next = new Image();
    next.onload = () => {
      img = next; x = y = 0; zoom.value = 1; last = 1; error.textContent = "";
      canvas.hidden = document.getElementById("zoom-box").hidden = false;
      document.getElementById("current").hidden = true;
      paint();
    };
    next.onerror = () => {
      input.value = "";
      error.textContent = "Questa foto non si riesce a leggere: prova con un JPG o un PNG.";
    };
    next.src = URL.createObjectURL(file);
  });
}

const fingers = new Map();
const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
});
canvas.addEventListener("pointermove", (e) => {
  const from = fingers.get(e.pointerId);
  if (!from) return;
  const before = fingers.size === 2 ? spread() : 0;
  const k = SIDE / canvas.clientWidth / fingers.size;
  x += (e.clientX - from.x) * k; y += (e.clientY - from.y) * k;
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (before) { zoom.value = zoom.value * (spread() / before); rescale(); } else paint();
});
for (const type of ["pointerup", "pointercancel"]) canvas.addEventListener(type, (e) => fingers.delete(e.pointerId));

form.addEventListener("submit", (e) => {
  if (!img || ready) return;
  e.preventDefault();
  const button = e.submitter;
  canvas.toBlob((blob) => {
    const files = new DataTransfer();
    files.items.add(new File([blob], "foto.jpg", { type: "image/jpeg" }));
    field.files = files.files;
    ready = true;
    form.requestSubmit(button);
    // Doppio tocco: la scheda non deve essere salvata due volte.
    setTimeout(() => form.querySelectorAll("button").forEach((b) => (b.disabled = true)));
  }, "image/jpeg", 0.9);
});
window.addEventListener("pageshow", () => {
  ready = false;
  form.querySelectorAll("button").forEach((b) => (b.disabled = false));
});
