import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { buildSlides } from "../lib/heroCampaign";
import { formatBRL } from "../lib/format";
import { productImage } from "../lib/images";

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function SpeakerIcon({ muted }) {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M11 5 6 9H3v6h3l5 4z" />
      {muted ? <path d="m22 9-6 6M16 9l6 6" /> : <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />}
    </svg>
  );
}

function VideoSlide({ slide, active, muted, onToggleMute, reduceMotion }) {
  const videoRef = useRef(null);
  const [fit, setFit] = useState("cover");
  const [failed, setFailed] = useState(false);
  const split = fit === "contain";

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = muted;
    if (active && !reduceMotion) video.play().catch(() => {});
    else video.pause();
  }, [active, muted, reduceMotion]);

  return (
    <div className="relative h-full w-full bg-azul-marinho">
      {!failed ? (
        <video
          ref={videoRef}
          muted={muted}
          loop
          playsInline
          autoPlay={!reduceMotion}
          preload="auto"
          poster={productImage(slide.poster, 960)}
          onLoadedMetadata={(e) => setFit(e.currentTarget.videoWidth / e.currentTarget.videoHeight >= 1.3 ? "cover" : "contain")}
          onError={() => setFailed(true)}
          className={`h-full w-full ${split ? "object-contain object-center md:object-right" : "object-cover"}`}
        >
          <source src={slide.src} type="video/mp4" />
        </video>
      ) : (
        <img src={productImage(slide.poster, 960)} alt="" className="h-full w-full object-contain object-center md:object-right" />
      )}
      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[70%] bg-gradient-to-t from-black/90 via-black/55 to-transparent" />
      {split && (
        <div aria-hidden="true" className="absolute inset-y-0 left-0 hidden w-3/5 bg-gradient-to-r from-black/80 via-black/50 to-transparent md:block" />
      )}
      <div
        className={`absolute inset-x-0 bottom-0 px-15 pb-5 pt-3 text-white sm:px-16 sm:pb-6 sm:pt-6 lg:pb-8 lg:pt-8 ${
          split ? "md:inset-y-0 md:flex md:w-[55%] md:flex-col md:justify-center" : ""
        }`}
      >
        {slide.eyebrow && <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-amarelo [text-shadow:0_1px_6px_rgba(0,0,0,0.8)] sm:text-xs">{slide.eyebrow}</p>}
        <h2 className="mt-0.5 line-clamp-2 text-base font-black leading-tight [text-shadow:0_1px_6px_rgba(0,0,0,0.8)] sm:mt-1 sm:text-2xl lg:text-3xl">{slide.title}</h2>
        {slide.pix != null && (
          <p className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 [text-shadow:0_1px_6px_rgba(0,0,0,0.8)] sm:mt-2">
            <span className="text-xl font-black text-amarelo sm:text-3xl">{formatBRL(slide.pix)}</span>
            <span className="order-3 w-full text-xs font-bold sm:order-none sm:w-auto sm:text-sm">no Pix ou Cripto (5% OFF)</span>
            <span className="text-xs text-white/70 line-through sm:text-sm">{formatBRL(slide.price)}</span>
          </p>
        )}
        <Link
          to={slide.link}
          className="mt-2 inline-flex items-center gap-2 rounded-full bg-amarelo px-4 py-2 text-xs font-black text-azul-marinho shadow transition hover:brightness-95 sm:mt-4 sm:px-5 sm:py-2.5 sm:text-sm"
        >
          Ver produto
          <span aria-hidden="true">→</span>
        </Link>
      </div>
      <button
        type="button"
        onClick={onToggleMute}
        aria-pressed={!muted}
        aria-label={muted ? "Ativar som" : "Desativar som"}
        className="absolute right-3 top-3 flex items-center gap-2 rounded-full bg-black/55 px-3 py-2 text-xs font-bold text-white backdrop-blur transition hover:bg-black/75 sm:right-4 sm:top-4 sm:text-sm"
      >
        <SpeakerIcon muted={muted} />
        <span>{muted ? "Ativar som" : "Desativar som"}</span>
      </button>
    </div>
  );
}

function ImageSlide({ slide, current }) {
  return (
    <Link to={slide.link ?? "/"} tabIndex={current ? 0 : -1} className="relative block h-full w-full" aria-label={slide.alt}>
      <picture>
        <source type={slide.media.type ?? "image/webp"} srcSet={slide.media.srcSet} sizes={slide.media.sizes} />
        <img
          src={slide.media.src}
          alt={slide.alt ?? ""}
          width={slide.width ?? 1600}
          height={slide.height ?? 538}
          loading="eager"
          fetchPriority="high"
          className="h-full w-full object-cover"
        />
      </picture>
    </Link>
  );
}

function PromoSlide({ slide, current }) {
  const amarelo = slide.theme === "amarelo";
  return (
    <div className={`relative h-full w-full ${amarelo ? "bg-amarelo text-azul-marinho" : "bg-azul-vibrante text-white"}`}>
      {slide.media && <img src={slide.media} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />}
      {slide.media && <div aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent" />}
      <div className="relative flex h-full flex-col items-center justify-center gap-2 px-15 text-center sm:gap-3 sm:px-16">
        <h2 className="text-xl font-black drop-shadow sm:text-3xl lg:text-4xl">{slide.title}</h2>
        {slide.text && <p className={`max-w-xl text-sm sm:text-base ${slide.media ? "text-white drop-shadow" : ""}`}>{slide.text}</p>}
        {slide.cta && (
          <Link
            to={slide.link ?? "/"}
            tabIndex={current ? 0 : -1}
            className={`mt-1 rounded-full px-5 py-2 text-sm font-bold ${amarelo && !slide.media ? "bg-azul-marinho text-white" : "bg-amarelo text-azul-marinho"}`}
          >
            {slide.cta}
          </Link>
        )}
      </div>
    </div>
  );
}

export default function HeroBanner({ slides: customSlides, products = [] }) {
  const slides = useMemo(() => customSlides ?? buildSlides(products), [customSlides, products]);
  const [index, setIndex] = useState(0);
  const [inView, setInView] = useState(false);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(true);
  const ref = useRef(null);
  const reduceMotion = useRef(prefersReducedMotion()).current;
  const current = slides[index] ?? slides[0];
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
    const timer = setTimeout(() => setIndex((i) => (i + 1) % slides.length), current.duration);
    return () => clearTimeout(timer);
  }, [canAutoplay, index, current.duration, slides.length]);

  const go = (delta) => setIndex((i) => (i + delta + slides.length) % slides.length);

  return (
    <section
      ref={ref}
      role="region"
      aria-roledescription="carrossel"
      aria-label="Destaques"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={(event) => {
        if (event.target.matches?.(":focus-visible")) setPaused(true);
      }}
      onBlur={() => setPaused(false)}
      className="relative bg-azul-marinho"
    >
      <div className="relative mx-auto aspect-[16/9] w-full max-w-7xl max-[359px]:aspect-[4/3] sm:aspect-[2/1] lg:aspect-[2048/688]">
        <div key={current.id} className="absolute inset-0" data-slide={current.id} data-index={index}>
          {current.type === "video" && (
            <VideoSlide slide={current} active={inView && !reduceMotion} muted={muted} onToggleMute={() => setMuted((m) => !m)} reduceMotion={reduceMotion} />
          )}
          {current.type === "image" && <ImageSlide slide={current} current />}
          {current.type === "promo" && <PromoSlide slide={current} current />}
        </div>

        {slides.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label="Slide anterior"
              className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-2xl leading-none text-white backdrop-blur transition-colors hover:bg-black/70"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label="Próximo slide"
              className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-2xl leading-none text-white backdrop-blur transition-colors hover:bg-black/70"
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
