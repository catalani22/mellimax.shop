export default function Header() {
  return (
    <header className="bg-azul-marinho">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <img
          src="/brand/logo-512.webp"
          alt="MeLLi Max Shop"
          className="h-12 w-12 rounded-md"
          width="48"
          height="48"
        />
        <nav className="flex gap-6 text-sm font-medium text-white">
          <a href="/" className="hover:text-amarelo">
            Início
          </a>
        </nav>
      </div>
    </header>
  );
}
