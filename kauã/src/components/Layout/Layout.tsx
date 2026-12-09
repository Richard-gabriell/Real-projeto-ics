import { NavLink, Outlet, useLocation } from "react-router-dom";
import { BookOpen, Compass, GraduationCap, Hand, Home, Settings } from "lucide-react";

const NAV_ITEMS = [
  { to: "/", label: "Início", icon: Home },
  { to: "/studio", label: "Estúdio", icon: Hand },
  { to: "/library", label: "Biblioteca", icon: BookOpen },
  { to: "/explore", label: "Explorar", icon: Compass },
  { to: "/learn", label: "Aprender", icon: GraduationCap },
  { to: "/settings", label: "Configurações", icon: Settings },
];

const TITLES: Record<string, { title: string; sub: string }> = {
  "/": { title: "HANDVERSE", sub: "Plataforma de criação digital com reconhecimento avançado de mãos" },
  "/studio": { title: "Estúdio", sub: "Webcam, reconstrução 3D e área de criação" },
  "/library": { title: "Biblioteca Pessoal", sub: "Suas criações salvas localmente" },
  "/explore": { title: "Explorar", sub: "Modelos prontos para reproduzir com as mãos" },
  "/learn": { title: "Aprender", sub: "Tutoriais e montagem passo a passo" },
  "/settings": { title: "Configurações", sub: "Webcam, sensibilidade e desempenho" },
};

export default function Layout() {
  const location = useLocation();
  const path = location.pathname;
  const meta = TITLES[path] ?? TITLES["/"];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-logo">
          <div className="logo-mark">H</div>
          <div>
            <div className="logo-text">HANDVERSE</div>
            <div className="logo-sub">Gestos 3D</div>
          </div>
        </div>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink key={item.to} to={item.to} className={({ isActive }) => `nav-item${isActive ? " active" : ""}`}>
              <Icon size={18} />
              {item.label}
            </NavLink>
          );
        })}
      </aside>
      <div className="main-area">
        <header className="topbar">
          <div>
            <h1>{meta.title}</h1>
            <div className="topbar-sub">{meta.sub}</div>
          </div>
          <div className="topbar-spacer" />
          <span className="badge pulse">SISTEMA ONLINE</span>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
