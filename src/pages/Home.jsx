import Header from "../components/Header";
import Footer from "../components/Footer";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-fundo text-azul-logo">
      <Header />
      <main className="flex flex-1 flex-col">
        <section className="bg-azul-marinho">
          <img
            src="/brand/capa-1-1600.webp"
            srcSet="/brand/capa-1-800.webp 800w, /brand/capa-1-1600.webp 1600w"
            sizes="100vw"
            alt="MeLLi Max Shop"
            width="1600"
            height="538"
            fetchPriority="high"
            className="mx-auto w-full max-w-6xl"
          />
        </section>
        <section className="mx-auto flex w-full max-w-6xl flex-col items-center px-4 py-16 text-center">
          <span className="rounded-full bg-amarelo px-4 py-1 text-xs font-bold uppercase tracking-wider text-azul-marinho">
            Em construção
          </span>
          <h1 className="mt-6 text-4xl font-black text-azul-marinho sm:text-5xl">
            MeLLi Max Shop
          </h1>
          <p className="mt-4 max-w-xl text-lg">
            Importação direta e estoque no Brasil com frete grátis.
            Vitrine no ar em breve.
          </p>
          <button
            type="button"
            className="mt-8 rounded-lg bg-azul-vibrante px-6 py-3 font-semibold text-white transition-colors hover:bg-azul-claro"
          >
            Avise-me no lançamento
          </button>
        </section>
      </main>
      <Footer />
    </div>
  );
}
