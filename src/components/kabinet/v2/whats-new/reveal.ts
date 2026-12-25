// "Yangi ko'rinishni ochish" effekti: tugmadan yorug' doira yoyiladi, ostidan kabinet
// ochiladi, oltin zarrachalar sochiladi. Kutubxonasiz: View Transitions + WAAPI (faqat
// transform/opacity — arzon telefonda ham silliq). Jami < 1,5 s, bosishlarni to'smaydi.

const CIRCLE_MS = 620;
const SPARK_MS = 900;
const SPARKS = 22;
const EASING = "cubic-bezier(0.3, 0.1, 0.2, 1)";
const RING_PX = 320;

export const REVEAL_CLASS = "wn-vt";

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function supportsReveal(): boolean {
  return typeof document.startViewTransition === "function";
}

function buildFx(x: number, y: number, radius: number): { node: HTMLElement; play: () => void } {
  const node = document.createElement("div");
  node.className = "wn-fx";
  node.setAttribute("aria-hidden", "true");
  const ring = document.createElement("i");
  ring.className = "wn-ring";
  ring.style.cssText = `left:${x - RING_PX / 2}px;top:${y - RING_PX / 2}px;width:${RING_PX}px;height:${RING_PX}px`;
  node.append(ring);
  const sparks = Array.from({ length: SPARKS }, (_, i) => {
    const el = document.createElement("i");
    el.className = "wn-spark";
    const size = 3 + (i % 4);
    el.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px`;
    node.append(el);
    return el;
  });
  const play = () => {
    // Halqa doira cheti bilan bir xil tezlikda (bir xil vaqt va egri chiziq).
    const scale = radius / (RING_PX * 0.46);
    ring.animate([{ transform: "scale(0)", opacity: 1 }, { opacity: 0.9, offset: 0.6 }, { transform: `scale(${scale})`, opacity: 0 }], { duration: CIRCLE_MS, easing: EASING, fill: "both" });
    const spread = Math.min(420, Math.max(innerWidth, innerHeight) * 0.45);
    sparks.forEach((el, i) => {
      const angle = (i / SPARKS) * Math.PI * 2 + Math.random() * 0.4;
      const dist = spread * (0.45 + Math.random() * 0.55);
      const dx = Math.cos(angle) * dist;
      const dy = Math.sin(angle) * dist;
      el.animate(
        [
          { transform: "translate(-50%, -50%) scale(0.4)", opacity: 0 },
          { opacity: 1, offset: 0.15 },
          { transform: `translate(${dx * 0.85}px, ${dy * 0.85}px) scale(1)`, opacity: 1, offset: 0.6 },
          { transform: `translate(${dx}px, ${dy + 36}px) scale(0.3)`, opacity: 0 },
        ],
        { duration: SPARK_MS, delay: Math.random() * 120, easing: "cubic-bezier(0.15, 0.7, 0.4, 1)", fill: "both" },
      );
    });
  };
  return { node, play };
}

/** `update` — oynani yopadigan sinxron holat o'zgarishi (flushSync). */
export function playReveal(origin: DOMRect, update: () => void): void {
  const x = origin.left + origin.width / 2;
  const y = origin.top + origin.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const root = document.documentElement;
  const fx = buildFx(x, y, radius);
  const cleanup = () => {
    fx.node.remove();
    root.classList.remove(REVEAL_CLASS);
  };
  let updated = false;
  const run = () => {
    if (updated) return;
    updated = true;
    update();
  };
  root.classList.add(REVEAL_CLASS);
  try {
    const transition = document.startViewTransition(() => {
      run();
      document.body.append(fx.node);
    });
    // O'tish paytida brauzer sahifani bosishga yopadi (nishon — <html>). Bosilsa — o'tish
    // darhol tugaydi va bosish ostidagi tugma/havolaga uzatiladi.
    const skip = () => transition.skipTransition();
    const forward = (event: MouseEvent) => {
      if (event.target !== root) return;
      event.stopPropagation();
      skip();
      const { clientX, clientY } = event;
      requestAnimationFrame(() => {
        const target = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>("a, button");
        target?.click();
      });
    };
    addEventListener("pointerdown", skip, true);
    addEventListener("click", forward, true);
    addEventListener("keydown", skip, true);
    const release = () => {
      removeEventListener("pointerdown", skip, true);
      removeEventListener("keydown", skip, true);
      // Oxirgi bosishning click'i pointerdown'dan keyinroq keladi.
      setTimeout(() => removeEventListener("click", forward, true), 400);
    };
    transition.finished.then(release, release);
    transition.ready
      .then(() => {
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: CIRCLE_MS, easing: EASING, fill: "both", pseudoElement: "::view-transition-new(root)" },
        );
        fx.play();
        setTimeout(cleanup, SPARK_MS + 160);
      })
      // O'tish bekor qilindi (masalan, oyna fonda) — kabinet baribir ochiq.
      .catch(cleanup);
    transition.updateCallbackDone.catch(run);
  } catch {
    run();
    cleanup();
  }
}
