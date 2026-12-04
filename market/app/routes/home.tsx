import { useEffect } from "react";
import { env } from "../../server/env";
import { LandingBody } from "../components/LandingBody";
import { seo } from "../seo";
import landingCss from "../styles/landing.css?url";
import type { Route } from "./+types/home";

export const loader = () => ({ origin: env.publicUrl });

export const links: Route.LinksFunction = () => [{ rel: "stylesheet", href: landingCss }];

export function meta({ loaderData: data }: Route.MetaArgs) {
  const origin = data?.origin ?? "";
  const description =
    "DashHub turns a Nest Hub, a tablet or any browser into a touch panel for OBS, Twitch, Spotify, Discord, Home Assistant, your lights and your AI agents. Free and open source, for Windows, Linux and macOS.";
  return seo({
    title: "DashHub · Turn the screen on your desk into a control deck for your PC",
    description,
    origin,
    path: "/",
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "SoftwareApplication",
        name: "DashHub",
        description,
        url: `${origin}/`,
        applicationCategory: "UtilitiesApplication",
        operatingSystem: "Windows, Linux, macOS",
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
        downloadUrl: "https://github.com/alexistb2904/DashHub/releases/latest",
        codeRepository: "https://github.com/alexistb2904/DashHub",
        license: "https://github.com/alexistb2904/DashHub/blob/main/LICENSE",
        image: `${origin}/demo/media/dashhub-film.webp`,
        screenshot: `${origin}/demo/media/editor-demo.webp`,
      },
      {
        "@context": "https://schema.org",
        "@type": "WebSite",
        name: "DashHub",
        url: `${origin}/`,
        potentialAction: { "@type": "SearchAction", target: `${origin}/extensions?q={search_term_string}`, "query-input": "required name=search_term_string" },
      },
    ],
  });
}

/** The live tour: the demo Hub swipes its pages as the chapters scroll past, and texts rise once as they arrive. */
function useTour() {
  useEffect(() => {
    const frame = document.querySelector<HTMLIFrameElement>(".screen iframe");
    const stage = document.querySelector<HTMLElement>(".stage");
    const dock = document.querySelector(".dock");
    if (!frame || !stage || !dock) return;
    const screen = frame.parentElement!;
    const chapters = [...document.querySelectorAll<HTMLElement>(".chapter")];
    const tabs = [...document.querySelectorAll<HTMLButtonElement>(".chapters button")];
    const steps = [...document.querySelectorAll<HTMLElement>(".steps > div")];
    const cleanups: (() => void)[] = [];

    const scale = new ResizeObserver(() => frame.style.setProperty("--s", String(screen.clientWidth / 1024)));
    scale.observe(screen);
    cleanups.push(() => scale.disconnect());

    const settle = () => {
      if (!stage.classList.contains("docked")) return void (stage.style.paddingTop = "");
      const content = [...stage.children].reduce((top, el) => Math.max(top, (el as HTMLElement).offsetTop + (el as HTMLElement).offsetHeight), 0);
      const used = content - parseFloat(getComputedStyle(stage).paddingTop) + parseFloat(getComputedStyle(stage).paddingBottom);
      stage.style.paddingTop = `${Math.max(16, (stage.clientHeight - used) / 2)}px`;
    };
    const docking = new IntersectionObserver(
      ([e]) => {
        stage.classList.toggle("docked", !e.isIntersecting && e.boundingClientRect.top < innerHeight / 2);
        settle();
      },
      { rootMargin: "-64px 0px 0px 0px" },
    );
    docking.observe(dock);
    addEventListener("resize", settle);
    cleanups.push(() => docking.disconnect(), () => removeEventListener("resize", settle));

    const tell = (message: object) => frame.contentWindow?.postMessage(message, location.origin);
    // A screen keeps its profile between visits, so the tour always starts from the general one.
    const onLoad = () => tell({ profile: "general" });
    frame.addEventListener("load", onLoad);
    cleanups.push(() => frame.removeEventListener("load", onLoad));

    let current = 0;
    const show = (index: number) => {
      if (index === current) return;
      current = index;
      chapters.forEach((c, i) => c.classList.toggle("on", i === index));
      tabs.forEach((t, i) => t.setAttribute("aria-current", String(i === index)));
      const chapter = chapters[index];
      tell({ profile: chapter.dataset.profile ?? "general", page: Number(chapter.dataset.page) });
      if ("approval" in chapter.dataset) setTimeout(() => current === index && tell({ approval: true }), 700);
    };
    const onStep = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && show(steps.indexOf(e.target as HTMLElement))), { rootMargin: "-50% 0px -50% 0px" });
    steps.forEach((s) => onStep.observe(s));
    cleanups.push(() => onStep.disconnect());

    tabs.forEach((tab, i) => {
      const go = () => {
        const top = steps[i].getBoundingClientRect().top + scrollY - innerHeight / 2 + 2;
        scrollTo({ top, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      };
      tab.addEventListener("click", go);
      cleanups.push(() => tab.removeEventListener("click", go));
    });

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
    cleanups.push(() => reveal.disconnect());

    return () => cleanups.forEach((c) => c());
  }, []);
}

export default function Home() {
  useTour();
  return <LandingBody />;
}
