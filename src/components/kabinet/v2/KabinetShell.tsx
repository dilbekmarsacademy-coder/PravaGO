"use client";

// v2 kabinet qobig'i: kompyuterda yon menyu, telefonda yuqori panel + chiqib
// keladigan menyu. Pastida til, tun/kun rejimi, ism-familiya va Chiqish.
// Ro'yxatdan o'tgan yoki kirgan har bir foydalanuvchiga ochiladi (/tolov ga
// majburan yuborilmaydi). Pullik bo'limlar qulf bilan ko'rinadi; bosilsa
// "obuna kerak" oynasi. Haqiqiy himoya — backendda.

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import {
  AwardIcon,
  BookOpenCheckIcon,
  CrownIcon,
  DicesIcon,
  FlagIcon,
  GraduationCapIcon,
  HeartIcon,
  HomeIcon,
  LayersIcon,
  LifeBuoyIcon,
  SparklesIcon,
  LockIcon,
  LogOutIcon,
  MenuIcon,
  MoonIcon,
  ScrollTextIcon,
  SunIcon,
  SwordsIcon,
  MessageSquareWarningIcon,
  TargetIcon,
  TrophyIcon,
  UserIcon,
  UserPlusIcon,
  XIcon,
  CircleXIcon,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/shared/Logo";
import { setTheme, useTheme } from "@/components/shared/ThemeToggle";
import { LOCALE_META } from "@/lib/i18n";
import { applyLocale, useLocale } from "@/lib/i18n/useLocale";
import { getRegistration, savePreferredLanguage, syncAccount, useRegistration } from "@/lib/registration-store";
import { signOut } from "@/lib/api/auth";
import type { Me } from "@/lib/api/account";
import { kabinetAccess, type KabinetAccess } from "@/lib/progress/unlock";
import { requestSubscriptionGate } from "@/lib/subscription-gate";
import { V2_UPCOMING_SECTIONS } from "@/config/features";
import UserAvatar from "./UserAvatar";
import type { Dictionary } from "@/lib/i18n/dictionary";
import { KabinetContext, type KabinetContextValue } from "./KabinetContext";
import ForcePasswordChange from "@/components/kabinet/v2/ForcePasswordChange";
import CenterBlocked from "./CenterBlocked";

/** Menyu bandi: `needs` — qaysi huquq kerak (yo'q bo'lsa qulf va oyna). */
interface NavItem {
  href: string;
  icon: LucideIcon;
  label: (t: Dictionary) => string;
  needs?: keyof Pick<KabinetAccess, "tests">;
  testId: string;
}

const LEARN: NavItem[] = [
  { href: "/kabinet", icon: HomeIcon, label: (t) => t.kv2.nav.home, testId: "nav-home" },
  { href: "/kabinet/kurs", icon: GraduationCapIcon, label: (t) => t.kv2.nav.course, needs: "tests", testId: "nav-course" },
  { href: "/kabinet/trenirovka", icon: TargetIcon, label: (t) => t.kv2.nav.training, needs: "tests", testId: "nav-training" },
  { href: "/kabinet/random", icon: DicesIcon, label: (t) => t.kv2.nav.random, needs: "tests", testId: "nav-random" },
  { href: "/kabinet/biletlar", icon: LayersIcon, label: (t) => t.kv2.nav.tickets, testId: "nav-tickets" },
  { href: "/kabinet/yangi-testlar", icon: SparklesIcon, label: (t) => t.kabinet.newTests.title, testId: "nav-new-tests" },
  { href: "/kabinet/saqlanganlar", icon: HeartIcon, label: (t) => t.kv2.nav.saved, testId: "nav-saved" },
  { href: "/kabinet/qoidalar", icon: ScrollTextIcon, label: (t) => t.reference.nav, testId: "nav-reference" },
  { href: "/kabinet/imtihon", icon: FlagIcon, label: (t) => t.kv2.nav.finalExam, needs: "tests", testId: "nav-final-exam" },
  { href: "/kabinet/sertifikatlar", icon: AwardIcon, label: (t) => t.kv2.nav.certificates, needs: "tests", testId: "nav-certificates" },
];

/** "Imtihon" guruhi (v2 4-bosqich): sinov imtihoni, natijalar, xato savollar. */
const EXAM: NavItem[] = [
  { href: "/kabinet/imtihon-topshirish", icon: BookOpenCheckIcon, label: (t) => t.kv2.nav.mockExam, testId: "nav-mock-exam" },
  { href: "/kabinet/natijalar", icon: TrophyIcon, label: (t) => t.kv2.nav.results, testId: "nav-results" },
  { href: "/kabinet/xatolar", icon: CircleXIcon, label: (t) => t.kv2.nav.mistakes, testId: "nav-mistakes" },
];

/** "Hamjamiyat" guruhi (v2 5-bosqich): imtihonda tushgan savol, referal, Bilimlar jangi. */
const COMMUNITY: NavItem[] = [
  { href: "/kabinet/imtihon-savollari", icon: MessageSquareWarningIcon, label: (t) => t.community.nav.examQuestions, testId: "nav-exam-reports" },
  { href: "/kabinet/bilimlar-jangi", icon: SwordsIcon, label: (t) => t.community.nav.battle, testId: "nav-battle" },
  { href: "/kabinet/referal", icon: UserPlusIcon, label: (t) => t.community.nav.referral, testId: "nav-referral" },
];

/**
 * "Hisob" bo'limi tarifga qarab: markaz o'quvchisida "Obuna sotib olish" yo'q — o'rniga
 * "Yordam"; faol Premium/Mentor egasida — "Mening obunam".
 */
function accountItems(access: KabinetAccess): NavItem[] {
  const profile: NavItem = { href: "/kabinet/profil", icon: UserIcon, label: (t) => t.kv2.nav.profile, testId: "nav-profile" };
  if (access.tier === "center") return [{ href: "/kabinet/yordam", icon: LifeBuoyIcon, label: (t) => t.kv2.nav.help, testId: "nav-help" }, profile];
  const mine = access.tier === "premium" || access.tier === "mentor";
  return [{ href: "/kabinet/obuna", icon: CrownIcon, label: (t) => (mine ? t.kv2.nav.mySubscription : t.kv2.nav.subscription), testId: "nav-subscription" }, profile];
}

/** Hali tayyor bo'lmagan bo'limlar — faqat V2_UPCOMING_SECTIONS yoqilganda ("Tez orada", bosilmaydi). */
const UPCOMING: { icon: LucideIcon; label: (t: Dictionary) => string }[] = [];

function isActive(pathname: string, href: string): boolean {
  return href === "/kabinet" ? pathname === "/kabinet" : pathname === href || pathname.startsWith(`${href}/`);
}

export default function KabinetShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const registration = useRegistration();
  const [me, setMe] = useState<Me | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [centerBlocked, setCenterBlocked] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const next = await syncAccount();
      setMe(next);
      if (!next.registered && !getRegistration()) router.replace("/?kirish");
      else setCenterBlocked(next.type === "CENTER" && !next.access);
    } catch {
      // Tarmoq xatosi — oxirgi ma'lum holat (klient nusxasi); ro'yxati yo'q bo'lsa bosh sahifa.
      if (!getRegistration()) router.replace("/?kirish");
    } finally {
      setLoaded(true);
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  // Profilda saqlangan til (boshqa qurilmada tanlangan) cookie'dagidan ustun.
  useEffect(() => {
    const preferred = getRegistration()?.preferredLanguage;
    if (preferred && preferred !== document.documentElement.getAttribute("data-locale")) applyLocale(preferred);
  }, []);

  // Sahifa almashganda telefondagi menyu yopiladi.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMenuOpen(false);
  }, [pathname]);

  const value = useMemo<KabinetContextValue>(() => {
    // Server javobi bo'lmasa — klient nusxasidagi oxirgi ma'lum holat (faqat UI uchun).
    // Video huquqi noma'lum — ochiq deb olinmaydi (aks holda Standart egasida bir lahza "Premium").
    const fallback = registration?.status === "active" ? { access: true, videoAccess: false } : { access: false };
    return {
      me,
      access: kabinetAccess(me ?? fallback),
      firstName: me?.profile?.firstName ?? registration?.firstName ?? "",
      lastName: me?.profile?.lastName ?? registration?.lastName ?? "",
      refresh,
    };
  }, [me, registration, refresh]);

  async function handleLogout() {
    await signOut();
    router.push("/");
  }

  if (centerBlocked) return <CenterBlocked onLogout={handleLogout} />;
  // Vaqtinchalik parol: yangi parol qo'yilmaguncha kabinet yopiq (backend ham 403).
  if (me?.mustChangePassword) return <ForcePasswordChange onDone={refresh} onLogout={handleLogout} />;

  if (!loaded && !registration) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background">
        <div className="size-8 animate-spin rounded-full border-2 border-brand border-t-transparent motion-reduce:animate-none" />
      </main>
    );
  }

  return (
    <KabinetContext.Provider value={value}>
      <div className="min-h-dvh bg-background" data-testid="kabinet-shell" data-tier={value.me ? value.access.tier : "pending"}>
        {/* Kompyuter: yon menyu */}
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 flex-col border-r border-sidebar-border bg-sidebar lg:flex" data-testid="kabinet-sidebar" data-exam-hide>
          <SidebarBody pathname={pathname} access={value.access} tierKnown={Boolean(value.me)} name={`${value.firstName} ${value.lastName}`.trim()} avatarUrl={value.me?.avatarUrl ?? null} onLogout={handleLogout} />
        </aside>

        {/* Telefon: yuqori panel */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-background/95 px-4 backdrop-blur lg:hidden" data-exam-hide>
          <Link href="/kabinet" aria-label="PravaIshonch" className="flex items-center">
            <Logo className="h-7 w-auto" />
          </Link>
          <DialogPrimitive.Root open={menuOpen} onOpenChange={setMenuOpen}>
            <DialogPrimitive.Trigger
              className="flex size-10 items-center justify-center rounded-full border border-border text-foreground transition-colors hover:border-neon-orange/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              data-testid="kabinet-menu-open"
            >
              <MenuIcon className="size-5" aria-hidden />
              <MenuLabel />
            </DialogPrimitive.Trigger>
            <DialogPrimitive.Portal>
              <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/60 transition-opacity duration-200 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 motion-reduce:transition-none" />
              <DialogPrimitive.Popup
                className="fixed inset-y-0 left-0 z-50 flex w-[min(20rem,88vw)] flex-col border-r border-sidebar-border bg-sidebar shadow-2xl outline-none transition-transform duration-200 data-[ending-style]:-translate-x-full data-[starting-style]:-translate-x-full motion-reduce:transition-none"
                data-testid="kabinet-menu"
              >
                <DialogPrimitive.Title className="sr-only">
                  <MenuLabel />
                </DialogPrimitive.Title>
                {/* Fokus menyudagi birinchi bandga tushadi (yopish tugmasi oxirida). */}
                <SidebarBody pathname={pathname} access={value.access} tierKnown={Boolean(value.me)} name={`${value.firstName} ${value.lastName}`.trim()} avatarUrl={value.me?.avatarUrl ?? null} onLogout={handleLogout} onNavigate={() => setMenuOpen(false)} />
                <DialogPrimitive.Close
                  className="absolute top-3 right-3 z-10 flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  data-testid="kabinet-menu-close"
                >
                  <XIcon className="size-4" aria-hidden />
                  <CloseLabel />
                </DialogPrimitive.Close>
              </DialogPrimitive.Popup>
            </DialogPrimitive.Portal>
          </DialogPrimitive.Root>
        </header>

        <div className="lg:pl-72" data-exam-pad>
          <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8 lg:px-10">{children}</main>
        </div>
      </div>
    </KabinetContext.Provider>
  );
}

function MenuLabel() {
  const { t } = useLocale();
  return <span className="sr-only">{t.kv2.nav.menu}</span>;
}

function CloseLabel() {
  const { t } = useLocale();
  return <span className="sr-only">{t.kv2.nav.closeMenu}</span>;
}

function SidebarBody({
  pathname,
  access,
  tierKnown,
  name,
  avatarUrl,
  onLogout,
  onNavigate,
}: {
  pathname: string;
  access: KabinetAccess;
  tierKnown: boolean;
  name: string;
  avatarUrl: string | null;
  onLogout: () => void;
  /** Telefondagi menyu: band bosilganda yopiladi (shu sahifaning o'zi bo'lsa ham). */
  onNavigate?: () => void;
}) {
  const { t } = useLocale();
  return (
    <>
      <div className="flex h-16 shrink-0 items-center px-6">
        <Link href="/kabinet" aria-label="PravaIshonch">
          <Logo className="h-8 w-auto" />
        </Link>
      </div>
      <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label={t.kv2.nav.menu}>
        <NavGroup title={t.kv2.nav.groupLearn} items={LEARN} pathname={pathname} access={access} onNavigate={onNavigate} />
        <NavGroup title={t.kv2.nav.groupExam} items={EXAM} pathname={pathname} access={access} onNavigate={onNavigate} />
        <NavGroup title={t.community.nav.group} items={COMMUNITY} pathname={pathname} access={access} onNavigate={onNavigate} />
        <NavGroup title={t.kv2.nav.groupAccount} items={accountItems(access)} pathname={pathname} access={access} onNavigate={onNavigate} />
        {V2_UPCOMING_SECTIONS && UPCOMING.length > 0 && (
          <ul className="mt-4 flex flex-col gap-0.5 border-t border-sidebar-border pt-4" data-testid="nav-upcoming">
            {UPCOMING.map((item) => (
              <li key={item.label(t)} className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted-foreground/70">
                <item.icon className="size-4" aria-hidden />
                <span className="flex-1">{item.label(t)}</span>
                <span className="rounded-full border border-border px-2 py-0.5 text-[0.65rem] font-semibold tracking-wide uppercase">{t.kv2.nav.soon}</span>
              </li>
            ))}
          </ul>
        )}
      </nav>
      <SidebarFooter name={name} avatarUrl={avatarUrl} tier={tierKnown ? access.tier : null} onLogout={onLogout} />
    </>
  );
}

function NavGroup({ title, items, pathname, access, onNavigate }: { title: string; items: NavItem[]; pathname: string; access: KabinetAccess; onNavigate?: () => void }) {
  const { t } = useLocale();
  return (
    <div className="mt-4 first:mt-1">
      <p className="px-3 pb-1.5 font-mono text-[0.65rem] font-semibold tracking-[0.18em] text-muted-foreground uppercase">{title}</p>
      <ul className="flex flex-col gap-0.5">
        {items.map((item) => {
          const locked = Boolean(item.needs && !access[item.needs]);
          const active = isActive(pathname, item.href);
          const className = cn(
            "group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            active
              ? "bg-gradient-to-r from-neon-orange/15 to-gold/5 text-foreground ring-1 ring-neon-orange/30"
              : "text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-foreground",
          );
          const inner = (
            <>
              <item.icon className={cn("size-4.5 shrink-0", active ? "text-neon-orange" : "text-muted-foreground group-hover:text-neon-orange")} aria-hidden />
              <span className="flex-1">{item.label(t)}</span>
              {locked && <LockIcon className="size-3.5 text-gold" aria-label={t.kv2.home.locked} />}
            </>
          );
          return (
            <li key={item.href}>
              {locked ? (
                <button type="button" className={className} onClick={() => requestSubscriptionGate("subscription")} data-testid={item.testId} data-locked="true">
                  {inner}
                </button>
              ) : (
                <Link href={item.href} className={className} aria-current={active ? "page" : undefined} data-testid={item.testId} onClick={onNavigate}>
                  {inner}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SidebarFooter({ name, avatarUrl, tier, onLogout }: { name: string; avatarUrl: string | null; tier: KabinetAccess["tier"] | null; onLogout: () => void }) {
  const { t, locale } = useLocale();
  const theme = useTheme();

  return (
    <div className="shrink-0 border-t border-sidebar-border p-3" data-testid="kabinet-sidebar-footer">
      <div className="grid grid-cols-2 gap-2">
        <div role="group" aria-label={t.kv2.bottom.language} className="col-span-2 grid grid-cols-3 gap-1 rounded-xl bg-sidebar-accent p-1">
          {LOCALE_META.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => {
                applyLocale(item.value);
                savePreferredLanguage(item.value);
              }}
              aria-pressed={locale === item.value}
              title={item.nativeName}
              data-testid={`lang-${item.value}`}
              className={cn(
                "rounded-lg py-1.5 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                locale === item.value ? "bg-background text-foreground shadow-sm ring-1 ring-border" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {item.value === "uz-latn" ? "Lotin" : item.value === "uz-cyrl" ? "Кирилл" : "Рус"}
            </button>
          ))}
        </div>
        <div role="group" aria-label={t.kv2.bottom.theme} className="col-span-2 grid grid-cols-2 gap-1 rounded-xl bg-sidebar-accent p-1">
          {(["light", "dark"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setTheme(value)}
              aria-pressed={theme === value}
              data-testid={`theme-${value}`}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                theme === value ? "bg-background text-foreground shadow-sm ring-1 ring-border" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {value === "light" ? <SunIcon className="size-3.5" aria-hidden /> : <MoonIcon className="size-3.5" aria-hidden />}
              {value === "light" ? t.kv2.bottom.light : t.kv2.bottom.dark}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3 flex items-center gap-3 rounded-xl px-1">
        <UserAvatar name={name} url={avatarUrl} testId="kabinet-avatar" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground" data-testid="kabinet-user-name">{name}</p>
          {tier ? (
            <p className="truncate text-xs text-gold" data-testid="kabinet-tier">{t.kv2.tier[tier]}</p>
          ) : (
            <p className="skeleton-shimmer mt-1 h-3 w-16 rounded" aria-hidden data-testid="kabinet-tier-pending" />
          )}
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:border-danger/50 hover:text-danger focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          data-testid="kabinet-logout"
        >
          <LogOutIcon className="size-3.5" aria-hidden />
          {t.kv2.bottom.logout}
        </button>
      </div>
    </div>
  );
}
