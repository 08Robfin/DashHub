import "./font.css";
import "./landing.css";

const frame = document.querySelector<HTMLIFrameElement>(".screen iframe")!;
const screen = frame.parentElement!;
const chapters = [...document.querySelectorAll<HTMLElement>(".chapter")];
const tabs = [...document.querySelectorAll<HTMLButtonElement>(".chapters button")];
const steps = [...document.querySelectorAll<HTMLElement>(".steps > div")];

// The Hub is drawn at its real 1024 x 600 and scaled to the bezel, like the editor's preview.
new ResizeObserver(() => frame.style.setProperty("--s", String(screen.clientWidth / 1024))).observe(screen);

// When the stage docks under the top bar, it settles to the middle of the window and the captions come in.
const stage = document.querySelector<HTMLElement>(".stage")!;
const settle = () => {
  if (!stage.classList.contains("docked")) return void (stage.style.paddingTop = "");
  const content = [...stage.children].reduce((top, el) => Math.max(top, (el as HTMLElement).offsetTop + (el as HTMLElement).offsetHeight), 0);
  const used = content - parseFloat(getComputedStyle(stage).paddingTop) + parseFloat(getComputedStyle(stage).paddingBottom);
  stage.style.paddingTop = `${Math.max(16, (stage.clientHeight - used) / 2)}px`;
};
new IntersectionObserver(([e]) => {
  stage.classList.toggle("docked", !e.isIntersecting && e.boundingClientRect.top < innerHeight / 2);
  settle();
}, { rootMargin: "-64px 0px 0px 0px" }).observe(document.querySelector(".dock")!);
addEventListener("resize", settle);

const tell = (message: object) => frame.contentWindow?.postMessage(message, location.origin);
// A screen keeps its profile between visits, so the tour always starts from the general one.
frame.addEventListener("load", () => tell({ profile: "general" }));

let current = 0;
function show(index: number) {
  if (index === current) return;
  current = index;
  chapters.forEach((c, i) => c.classList.toggle("on", i === index));
  tabs.forEach((t, i) => t.setAttribute("aria-current", String(i === index)));
  const chapter = chapters[index];
  tell({ profile: chapter.dataset.profile ?? "general", page: Number(chapter.dataset.page) });
  if ("approval" in chapter.dataset) setTimeout(() => current === index && tell({ approval: true }), 700);
}

// A chapter is on while its step crosses the middle of the window.
const onStep = new IntersectionObserver(
  (entries) => entries.forEach((e) => e.isIntersecting && show(steps.indexOf(e.target as HTMLElement))),
  { rootMargin: "-50% 0px -50% 0px" },
);
steps.forEach((s) => onStep.observe(s));

tabs.forEach((tab, i) =>
  tab.addEventListener("click", () => {
    const top = steps[i].getBoundingClientRect().top + scrollY - innerHeight / 2 + 2;
    scrollTo({ top, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }),
);

const reveal = new IntersectionObserver(
  (entries) =>
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add("in");
      reveal.unobserve(e.target);
    }),
  { rootMargin: "0px 0px -12% 0px" },
);
document.querySelectorAll(".reveal").forEach((el) => reveal.observe(el));
