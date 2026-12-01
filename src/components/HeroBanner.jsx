import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

export const SLIDES = [
  {
    id: "capa",
    alt: "MeLLi Max Shop",
    link: "/",
    media: {
      type: "image",
      webp: "/brand/capa-1-1600.webp",
      srcSet: "/brand/capa-1-800.webp 800w, /brand/capa-1-1600.webp 1600w",
      sizes: "100vw",
    },
  },
  {
    id: "pix",
    theme: "amarelo",
    title: "5% OFF no Pix ou Cripto",
    text: "Desconto automático no checkout, sem cupom.",
    cta: "Ver produtos",
    link: "/",
  },
  {
    id: "frete",
    theme: "azul",
    title: "Frete Grátis para todo o Brasil",
    text: "Estoque no Brasil com envio em 4 a 8 dias úteis.",
    cta: "Ver produtos",
    link: "/",
  },
];

const AUTOPLAY_MS = 6000;
const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function Slide({ slide, current, videoRef }) {
  const { media } = slide;
  const amarelo = slide.theme === "amarelo";

  return (
    <Link to={slide.link ?? "/"} tabIndex={current ? 0 : -1} aria-hidden={!current} className="relative block h-full w-full">
      {media?.type === "video" && (
        <video ref={videoRef} className="h-full w-full object-cover" muted loop playsInline preload="metadata" poster={media.poster}>
          {media.webm && <source src={media.webm} type="video/webm" />}
          {media.mp4 && <source src={media.mp4} type="video/mp4" />}
        </video>
      )}
      {media?.type === "image" && (
        <picture>
          <source type="image/webp" srcSet={media.srcSet} sizes={media.sizes} />
          <img
            src={media.webp}
            alt={slide.alt ?? ""}
            width="1600"
            height="538"
            loading={current ? "eager" : "lazy"}
            fetchPriority={current ? "high" : "auto"}
            className="h-full w-full object-cover"
          />
        </picture>
      )}
      {(slide.title || slide.text) && (
        <div
          className={`absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center sm:gap-3 ${
            amarelo ? "bg-amarelo text-azul-marinho" : "bg-azul-vibrante text-white"
          }`}
        >
          <h2 className="text-xl font-black sm:text-3xl lg:text-4xl">{slide.title}</h2>
          {slide.text && <p className="max-w-xl text-sm sm:text-base">{slide.text}</p>}
          {slide.cta && (
            <span
              className={`mt-1 rounded-full px-5 py-2 text-sm font-bold ${
                amarelo ? "bg-azul-marinho text-white" : "bg-amarelo text-azul-marinho"
              }`}
            >
              {slide.cta}
            </span>
          )}
        </div>
      )}
    </Link>
  );
}

export default function HeroBanner({ slides = SLIDES }) {
  const [index, setIndex] = useState(0);
  const [inView, setInView] = useState(false);
  const [paused, setPaused] = useState(false);
  const ref = useRef(null);
  const videoRef = useRef(null);
  const reduceMotion = useRef(prefersReducedMotion()).current;
  const canAutoplay = inView && !paused && !reduceMotion && slides.length > 1;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold: 0.3 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!canAutoplay) return;
    const timer = setTimeout(() => setIndex((i) => (i + 1) % slides.length), AUTOPLAY_MS);
    return () => clearTimeout(timer);
  }, [canAutoplay, index, slides.length]);

  const videoActive = inView && !paused && !reduceMotion;
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (videoActive) video.play().catch(() => {});
    else video.pause();
  }, [videoActive, index]);

  const go = (delta) => setIndex((i) => (i + delta + slides.length) % slides.length);

  return (
    <section
      ref={ref}
      role="region"
      aria-roledescription="carrossel"
      aria-label="Destaques"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="relative bg-azul-marinho"
    >
      <div className="relative mx-auto aspect-[16/9] w-full max-w-7xl sm:aspect-[2/1] lg:aspect-[2048/688]">
        {slides.map((slide, i) => (
          <div key={slide.id} hidden={i !== index} className="absolute inset-0">
            <Slide slide={slide} current={i === index} videoRef={i === index ? videoRef : undefined} />
          </div>
        ))}

        {slides.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label="Slide anterior"
              className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/20 p-2 text-2xl leading-none text-white backdrop-blur transition-colors hover:bg-white/40"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label="Próximo slide"
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/20 p-2 text-2xl leading-none text-white backdrop-blur transition-colors hover:bg-white/40"
            >
              ›
            </button>
            <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5" role="group" aria-label="Escolher slide">
              {slides.map((slide, i) => (
                <button
                  key={slide.id}
                  type="button"
                  aria-label={`Ir para o slide ${i + 1}`}
                  aria-current={i === index ? "true" : undefined}
                  onClick={() => setIndex(i)}
                  className={`h-1.5 rounded-full transition-all ${i === index ? "w-6 bg-amarelo" : "w-1.5 bg-white/60 hover:bg-white"}`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
