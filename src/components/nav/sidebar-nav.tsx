"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Upload,
  Link2,
  Target,
  Calculator,
  Coins,
  History,
  Settings,
  TrendingUp,
  Wallet,
} from "lucide-react";

import { cn } from "@/lib/utils";

export type NavBadges = {
  vinculos: number;
  posicoesManuais: number;
  alvos: number;
};

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: keyof NavBadges;
  /** Texto do aria-label do contador, dado o número. */
  badgeRotulo?: (n: number) => string;
};

const pendencias = (n: number) => `${n} ${n === 1 ? "pendência" : "pendências"}`;

export const NAV_GROUPS: { titulo: string; itens: NavItem[] }[] = [
  {
    titulo: "Carteira",
    itens: [
      { href: "/", label: "Dashboard", icon: LayoutDashboard },
      { href: "/aporte", label: "Aporte", icon: Calculator },
      {
        href: "/alvos",
        label: "Carteira alvo",
        icon: Target,
        badge: "alvos",
        badgeRotulo: (n) => `${n} ${n === 1 ? "alerta" : "alertas"} na carteira alvo`,
      },
      { href: "/rendimento", label: "Rendimento", icon: TrendingUp },
      { href: "/historico", label: "Histórico", icon: History },
    ],
  },
  {
    titulo: "Dados",
    itens: [
      { href: "/import", label: "Import mensal", icon: Upload },
      {
        href: "/vinculos",
        label: "Vínculos",
        icon: Link2,
        badge: "vinculos",
        badgeRotulo: pendencias,
      },
      {
        href: "/posicoes-manuais",
        label: "Posições manuais",
        icon: Wallet,
        badge: "posicoesManuais",
        badgeRotulo: pendencias,
      },
      { href: "/dividendos", label: "Dividendos", icon: Coins },
    ],
  },
  {
    titulo: "Configuração",
    itens: [{ href: "/configuracoes", label: "Configurações", icon: Settings }],
  },
];

/**
 * Rota é considerada ativa em correspondência exata para "/" e por prefixo
 * para as demais (ex.: futuras sub-rotas de /aporte continuam destacadas).
 */
function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SidebarNav({ badges }: { badges?: NavBadges }) {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Navegação principal"
      className="flex h-full flex-col gap-1 p-3"
    >
      <div className="px-2 py-3">
        <span className="text-sm font-heading font-semibold tracking-tight">
          Gestão de Aportes
        </span>
      </div>
      {NAV_GROUPS.map((grupo) => (
        <div key={grupo.titulo} role="group" aria-label={grupo.titulo} className="mb-2">
          <p className="px-3 py-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {grupo.titulo}
          </p>
          <ul className="flex flex-col gap-1">
            {grupo.itens.map(({ href, label, icon: Icon, badge, badgeRotulo }) => {
              const active = isActive(pathname, href);
              const n = badge && badges ? badges[badge] : 0;
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                      active
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                  >
                    <Icon className="size-4 shrink-0" />
                    <span>{label}</span>
                    {n > 0 && (
                      <span
                        role="status"
                        data-slot="nav-badge"
                        aria-label={badgeRotulo ? badgeRotulo(n) : String(n)}
                        className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-xs font-semibold text-white"
                      >
                        <span aria-hidden>{badge === "alvos" ? "!" : n}</span>
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
