import { Component } from "react";
import { Link } from "react-router-dom";

export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="mx-auto max-w-7xl px-4 py-20 text-center">
        <h1 className="text-2xl font-black text-azul-marinho">Algo deu errado ao exibir esta página.</h1>
        <p className="mt-2 text-sm text-azul-logo">Recarregue a página ou volte para a loja.</p>
        <div className="mt-4 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-lg bg-azul-vibrante px-5 py-2.5 text-sm font-semibold text-white hover:bg-azul-claro"
          >
            Recarregar
          </button>
          <Link to="/" className="rounded-lg bg-white px-5 py-2.5 text-sm font-semibold text-azul-vibrante ring-1 ring-gray-200 hover:bg-gray-100">
            Voltar para a loja
          </Link>
        </div>
      </main>
    );
  }
}
