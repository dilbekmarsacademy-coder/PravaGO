"use client";

import { ExamAccessBadge } from "@/components/admin/users/ExamAccessBadge";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { DownloadIcon, KeyRoundIcon, SearchIcon } from "lucide-react";
import { adminDownloadUrl, adminFetch } from "@/lib/admin/api";
import { formatDate, formatPhone, formatRelative } from "@/lib/admin/format";
import { fullName, type AdminUserRow, type Paged } from "@/lib/admin/types";
import { buttonClasses } from "@/components/shared/Button";
import { showToast } from "@/components/shared/Toast";
import DeleteButton from "@/components/admin/DeleteButton";
import { ProgressBar, UserPaymentBadge } from "@/components/admin/StatusBadges";
import { EmptyState, ErrorBlock, LoadingBlock, Pagination, Panel, Select, Table, Td, TextInput, Th } from "@/components/admin/ui";
import { TempPasswordDialog } from "./TempPassword";
import { BulkSiteAccessBar, SelectCheckbox, SiteAccessDialog, SiteAccessToggleButton, SiteClosedBadge, useRowSelection, type SiteAccessTarget } from "./SiteAccess";

type SortKey = "registeredAt" | "lastActiveAt" | "name" | "progress";

/** "Yangi foydalanuvchilar" (type=SELF) — oldingi ro'yxat o'zgarishsiz. */
export default function SelfUsersTab() {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [payment, setPayment] = useState("");
  const [activity, setActivity] = useState("");
  const [access, setAccess] = useState("");
  const [examAccess, setExamAccess] = useState("");
  const [password, setPassword] = useState("");
  const [tempFor, setTempFor] = useState<AdminUserRow | null>(null);
  const [accessRequest, setAccessRequest] = useState<{ targets: SiteAccessTarget[]; blocked: boolean } | null>(null);
  const selection = useRowSelection();
  const target = (u: AdminUserRow): SiteAccessTarget => ({ id: u.id, name: fullName(u), siteAccessBlocked: u.siteAccessBlocked });
  const [sort, setSort] = useState<SortKey>("registeredAt");
  const [dir, setDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<AdminUserRow> | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Qidiruv — yozib bo'lgach 300 ms kutib.
  useEffect(() => {
    const id = setTimeout(() => {
      setQuery(q.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [q]);

  const params = new URLSearchParams({
    sort,
    dir,
    ...(query ? { q: query } : {}),
    ...(payment ? { payment } : {}),
    ...(activity ? { activity } : {}),
    ...(access ? { access } : {}),
    ...(examAccess ? { examAccess } : {}),
    ...(password ? { password } : {}),
  });
  const paramString = params.toString();

  const load = useCallback(async () => {
    setError(null);
    try {
      setData(await adminFetch<Paged<AdminUserRow>>(`users?${paramString}&page=${page}&pageSize=50`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Xatolik");
    }
  }, [paramString, page]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function remove(u: AdminUserRow) {
    await adminFetch(`users/${u.id}`, { method: "DELETE" });
    showToast({ message: `${fullName(u)} o'chirildi`, tone: "success" });
    load();
  }

  function toggleSort(key: SortKey) {
    if (sort === key) setDir(dir === "asc" ? "desc" : "asc");
    else {
      setSort(key);
      setDir(key === "name" ? "asc" : "desc");
    }
    setPage(1);
  }

  return (
    <>
      <Panel
        actions={
          <a href={adminDownloadUrl(`users/export.csv?${paramString}`)} className={buttonClasses({ variant: "secondary", size: "sm" })}>
            <DownloadIcon className="size-4" /> CSV eksport
          </a>
        }
        title="O'zi ro'yxatdan o'tganlar"
      >
        <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto] xl:grid-cols-[1fr_repeat(5,auto)]">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ism, familiya yoki telefon" className="pl-9" />
          </div>
          <Select
            value={payment}
            onChange={(e) => {
              setPayment(e.target.value);
              setPage(1);
            }}
            aria-label="To'lov holati"
          >
            <option value="">To&apos;lov: hammasi</option>
            <option value="paid">To&apos;lagan</option>
            <option value="unpaid">To&apos;lamagan</option>
            <option value="pending">Kutilmoqda</option>
          </Select>
          <Select
            value={activity}
            onChange={(e) => {
              setActivity(e.target.value);
              setPage(1);
            }}
            aria-label="Faollik"
          >
            <option value="">Faollik: hammasi</option>
            <option value="active">Faol (7 kun)</option>
            <option value="inactive">Nofaol</option>
          </Select>
          <Select
            value={access}
            onChange={(e) => {
              setAccess(e.target.value);
              setPage(1);
            }}
            aria-label="Sayt holati"
          >
            <option value="">Sayt: hammasi</option>
            <option value="blocked">Yopilganlar</option>
            <option value="open">Ochiqlar</option>
          </Select>
          <Select
            value={examAccess}
            onChange={(e) => {
              setExamAccess(e.target.value);
              setPage(1);
            }}
            aria-label="Yakuniy imtihon"
            data-testid="filter-exam-access"
          >
            <option value="">Imtihon: hammasi</option>
            <option value="granted">Imtihon ochilganlar</option>
          </Select>
          <Select
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setPage(1);
            }}
            aria-label="Parol"
            data-testid="filter-password"
          >
            <option value="">Parol: hammasi</option>
            <option value="none">Paroli yo&apos;q</option>
          </Select>
        </div>
        {error && <ErrorBlock message={error} onRetry={load} />}
        <BulkSiteAccessBar
          selected={[...selection.selected.values()]}
          onAction={(blocked) => setAccessRequest({ targets: [...selection.selected.values()], blocked })}
          onClear={selection.clear}
        />
        {!data ? (
          <LoadingBlock />
        ) : data.items.length === 0 ? (
          <EmptyState>Foydalanuvchi topilmadi</EmptyState>
        ) : (
          <>
            <Table>
              <thead>
                <tr>
                  <Th className="w-8">
                    <SelectCheckbox
                      label="Sahifadagi hammasini tanlash"
                      checked={data.items.every((u) => selection.selected.has(u.id))}
                      indeterminate={data.items.some((u) => selection.selected.has(u.id)) && !data.items.every((u) => selection.selected.has(u.id))}
                      onChange={() => selection.setAll(data.items.map(target), !data.items.every((u) => selection.selected.has(u.id)))}
                    />
                  </Th>
                  <Th onClick={() => toggleSort("name")} active={sort === "name"} dir={dir}>
                    Ism
                  </Th>
                  <Th>Telefon</Th>
                  <Th onClick={() => toggleSort("registeredAt")} active={sort === "registeredAt"} dir={dir}>
                    Ro&apos;yxatdan o&apos;tgan
                  </Th>
                  <Th onClick={() => toggleSort("lastActiveAt")} active={sort === "lastActiveAt"} dir={dir}>
                    Oxirgi faollik
                  </Th>
                  <Th>To&apos;lov</Th>
                  <Th onClick={() => toggleSort("progress")} active={sort === "progress"} dir={dir}>
                    Progress
                  </Th>
                  <Th>O&apos;tilgan kunlar</Th>
                  <Th>
                    <span className="sr-only">Amallar</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((u) => (
                  <tr key={u.id} className="transition-colors hover:bg-surface" data-testid="self-user-row">
                    <Td>
                      <SelectCheckbox label={`${fullName(u)} — tanlash`} checked={selection.selected.has(u.id)} onChange={() => selection.toggle(target(u))} />
                    </Td>
                    <Td>
                      <Link href={`/admin/users/${u.id}`} className="font-semibold text-foreground hover:text-brand">
                        {fullName(u)}
                      </Link>
                      {u.siteAccessBlocked && (
                        <span className="mt-1 block">
                          <SiteClosedBadge blockedAt={u.blockedAt} reason={u.blockReason} />
                        </span>
                      )}
                      {u.examAccess && (
                        <span className="mt-1 block">
                          <ExamAccessBadge expiresAt={u.examAccess.expiresAt} />
                        </span>
                      )}
                    </Td>
                    <Td className="font-mono text-xs whitespace-nowrap">
                      {formatPhone(u.phone)}
                      {u.hasPassword === false && u.phone && (
                        <button
                          type="button"
                          onClick={() => setTempFor(u)}
                          aria-label={`${fullName(u)} — vaqtinchalik parol berish`}
                          title="Paroli yo'q — vaqtinchalik parol berish"
                          className="mt-1 flex items-center gap-1 rounded-lg border border-warning/50 px-2 py-1 font-sans text-xs font-semibold text-foreground transition-colors hover:bg-warning/10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                          data-testid="row-temp-password"
                        >
                          <KeyRoundIcon className="size-3.5 text-warning" aria-hidden /> Parol berish
                        </button>
                      )}
                    </Td>
                    <Td className="whitespace-nowrap">{formatDate(u.registeredAt)}</Td>
                    <Td className="whitespace-nowrap">
                      <span className={u.active ? "text-success" : "text-muted-foreground"}>{formatRelative(u.lastActiveAt)}</span>
                    </Td>
                    <Td>
                      <UserPaymentBadge status={u.paymentStatus} />
                    </Td>
                    <Td>
                      <ProgressBar percent={u.progress.percent} />
                    </Td>
                    <Td className="font-mono text-xs">{u.progress.passedDays.length ? u.progress.passedDays.join(", ") : "—"}</Td>
                    <Td className="text-right whitespace-nowrap">
                      <SiteAccessToggleButton blocked={Boolean(u.siteAccessBlocked)} onClick={() => setAccessRequest({ targets: [target(u)], blocked: !u.siteAccessBlocked })} />
                      <DeleteButton iconOnly label="Foydalanuvchini o'chirish" confirmLabel="Ha, butunlay o'chirish" onDelete={() => remove(u)} testId="user-delete" />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={page} pageSize={50} total={data.total} onPage={setPage} />
          </>
        )}
        <TempPasswordDialog
          user={tempFor ? { id: tempFor.id, name: fullName(tempFor), phone: tempFor.phone } : null}
          onClose={() => setTempFor(null)}
          onDone={load}
        />
        <SiteAccessDialog
          request={accessRequest}
          onClose={() => setAccessRequest(null)}
          onDone={() => {
            setAccessRequest(null);
            selection.clear();
            load();
          }}
        />
      </Panel>
    </>
  );
}
