"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { adminFetch } from "@/lib/admin/api";
import { formatDateTime, formatPhone } from "@/lib/admin/format";
import { fullName } from "@/lib/admin/types";
import { Button } from "@/components/shared/Button";
import { showToast } from "@/components/shared/Toast";
import { EmptyState, ErrorBlock, LoadingBlock, Panel, Table, Td, Th } from "@/components/admin/ui";

interface Grant {
  id: string;
  grantedAt: string;
  expiresAt: string | null;
  ignoreCourse: boolean;
  grantedBy: string | null;
  user: { id: string; firstName: string | null; lastName: string | null; phone: string | null; login: string | null };
}

/** Yakuniy imtihon sahifasi: hozir shaxsan ochilganlar va "Yopish". */
export function FinalExamGrantsPanel() {
  const [items, setItems] = useState<Grant[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    adminFetch<{ items: Grant[] }>("final-exam/access")
      .then((r) => setItems(r.items))
      .catch((err) => setError(err instanceof Error ? err.message : "Xatolik"));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function revoke(g: Grant) {
    setBusy(g.user.id);
    try {
      await adminFetch(`final-exam/users/${g.user.id}/access/revoke`, { json: {} });
      showToast({ tone: "success", message: `${fullName(g.user)}: imtihon yopildi` });
      load();
    } catch (err) {
      showToast({ tone: "danger", message: err instanceof Error ? err.message : "Bajarib bo'lmadi" });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Panel title="Hozir shaxsan ochilganlar" className="mb-6">
      {error ? (
        <ErrorBlock message={error} onRetry={load} />
      ) : !items ? (
        <LoadingBlock />
      ) : items.length === 0 ? (
        <EmptyState>Hech kimga shaxsan ochilmagan</EmptyState>
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Foydalanuvchi</Th>
              <Th>Telefon</Th>
              <Th>Qachongacha</Th>
              <Th>Kim ochgan</Th>
              <Th>
                <span className="sr-only">Amallar</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {items.map((g) => (
              <tr key={g.id} data-testid="final-grant-row">
                <Td>
                  <Link href={`/admin/users/${g.user.id}`} className="font-semibold text-foreground hover:text-brand">
                    {fullName(g.user)}
                  </Link>
                  {g.ignoreCourse && <span className="mt-0.5 block text-xs text-muted-foreground">kurs shartisiz</span>}
                </Td>
                <Td className="font-mono text-xs whitespace-nowrap">{formatPhone(g.user.phone)}</Td>
                <Td className="whitespace-nowrap">{g.expiresAt ? formatDateTime(g.expiresAt) : "Admin yopgunicha"}</Td>
                <Td className="whitespace-nowrap">
                  {g.grantedBy ?? "—"}
                  <span className="block text-xs text-muted-foreground">{formatDateTime(g.grantedAt)}</span>
                </Td>
                <Td>
                  <Button variant="secondary" size="sm" disabled={busy === g.user.id} onClick={() => revoke(g)} data-testid="final-grant-revoke">
                    Yopish
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Panel>
  );
}
