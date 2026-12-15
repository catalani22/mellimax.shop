const ICONS = {
  tecnologia: (
    <>
      <path d="M4 14v-2a8 8 0 0 1 16 0v2" />
      <rect x="3" y="14" width="4" height="6" rx="1.5" />
      <rect x="17" y="14" width="4" height="6" rx="1.5" />
    </>
  ),
  "casa-cozinha": <path d="M3 11.5 12 4l9 7.5M5 10v10h14V10M10 20v-6h4v6" />,
  ferramentas: <path d="m14.7 6.3 2.4 2.4a4 4 0 0 0-5.4-5.4L4 17v3h3l5.3-5.3a4 4 0 0 0 5.4-5.4l-2.4 2.4-2.6-.7-.7-2.6z" />,
  beleza: (
    <>
      <path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
      <path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />
    </>
  ),
  moda: <path d="M6 8h12l1 12H5zM9 8V6a3 3 0 0 1 6 0v2" />,
  iluminacao: <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.6 1 1.4 1 2.5h6c0-1.1.3-1.9 1-2.5A6 6 0 0 0 12 3z" />,
  esporte: <path d="M6 8v8M18 8v8M3 10v4M21 10v4M6 12h12" />,
  pets: (
    <>
      <circle cx="7" cy="9" r="1.8" />
      <circle cx="12" cy="6.5" r="1.8" />
      <circle cx="17" cy="9" r="1.8" />
      <path d="M8.5 15.5a3.5 3.5 0 0 1 7 0c0 2-1.5 3.5-3.5 3.5s-3.5-1.5-3.5-3.5z" />
    </>
  ),
  automotivo: (
    <>
      <path d="M3 13l2-5a2 2 0 0 1 1.8-1.2h10.4A2 2 0 0 1 19 8l2 5v5h-2.5M3 18v-5M8.8 18h6.4" />
      <circle cx="7" cy="18" r="1.8" />
      <circle cx="17" cy="18" r="1.8" />
    </>
  ),
  "bebes-brinquedos": (
    <>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </>
  ),
  papelaria: <path d="m4 20 4-1L19 8l-3-3L5 16zM14 6l3 3" />,
  importados: <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9" />,
  relogios: (
    <>
      <circle cx="12" cy="12" r="5" />
      <path d="M12 9.5V12l1.8 1.2M9.5 7.2V4h5v3.2M9.5 16.8V20h5v-3.2" />
    </>
  ),
  games: (
    <>
      <path d="M7.5 6h9a4.5 4.5 0 0 1 4.4 5.4l-.8 4a2.6 2.6 0 0 1-4.5 1.2L14 15h-4l-1.6 1.6a2.6 2.6 0 0 1-4.5-1.2l-.8-4A4.5 4.5 0 0 1 7.5 6z" />
      <path d="M8 10.5h3M9.5 9v3" />
      <circle cx="15.5" cy="10" r="0.6" />
      <circle cx="17.5" cy="12" r="0.6" />
    </>
  ),
  "casa-inteligente": (
    <>
      <path d="M4 11.5 12 5l8 6.5M5.5 10.5V19h13v-8.5" />
      <path d="M9.5 15.5a3.5 3.5 0 0 1 5 0M12 19v-2" />
    </>
  ),
  "cozinha-gourmet": (
    <>
      <path d="M5 10h11v4.5a4.5 4.5 0 0 1-4.5 4.5h-2A4.5 4.5 0 0 1 5 14.5zM16 11.5h1.5a2.5 2.5 0 0 1 0 5H16" />
      <path d="M8.5 7.5V5.5M12 7.5V5.5" />
    </>
  ),
  viagem: (
    <>
      <rect x="5" y="8" width="14" height="11" rx="2" />
      <path d="M9 8V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M9 8v11M15 8v11" />
    </>
  ),
  "jardim-camping": <path d="M11.5 6 4 19h15zM11.5 6l4 13M11.5 6V4M11.5 4h3.5l-1 1.5 1 1.5h-3.5" />,
};

export default function DepartmentIcon({ id, className = "h-6 w-6" }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[id] ?? ICONS.importados}
    </svg>
  );
}
