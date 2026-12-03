import { formatNumber, formatSom } from "@/lib/admin/format";
import { Panel, Table, Td, Th } from "@/components/admin/ui";

// Payme/Click daromadi (backend: StatsService.onlineRevenue) — faqat to'langan buyurtmalar, so'mda.

export interface RevenueBucket {
  count: number;
  revenue: number;
}

interface Periods {
  total: RevenueBucket;
  today: RevenueBucket;
  d7: RevenueBucket;
  d30: RevenueBucket;
}

export interface OnlineRevenue extends Periods {
  providers: (Periods & { provider: "PAYME" | "CLICK"; label: string; byTariff: { tariff: string; label: string; count: number; revenue: number }[] })[];
  excludedTest: RevenueBucket;
  testUsers: number;
}

const PERIODS: { key: keyof Periods; label: string }[] = [
  { key: "today", label: "Bugun" },
  { key: "d7", label: "7 kun" },
  { key: "d30", label: "30 kun" },
  { key: "total", label: "Jami" },
];

function Cell({ b }: { b: RevenueBucket }) {
  return (
    <Td className="font-mono whitespace-nowrap">
      {formatSom(b.revenue)}
      <span className="ml-1 text-xs text-muted-foreground">· {formatNumber(b.count)} ta</span>
    </Td>
  );
}

export default function OnlineRevenuePanel({ data }: { data: OnlineRevenue }) {
  const tariffs = data.providers[0]?.byTariff ?? [];
  return (
    <Panel title={`Onlayn toʻlovlar (Payme, Click) · jami ${formatSom(data.total.revenue)}`}>
      <div className="grid gap-5" data-testid="online-revenue">
        <Table>
          <thead>
            <tr>
              <Th>Provayder</Th>
              {PERIODS.map((p) => (
                <Th key={p.key}>{p.label}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.providers.map((p) => (
              <tr key={p.provider}>
                <Td>{p.label}</Td>
                {PERIODS.map((x) => (
                  <Cell key={x.key} b={p[x.key]} />
                ))}
              </tr>
            ))}
            <tr className="font-semibold">
              <Td>Jami</Td>
              {PERIODS.map((x) => (
                <Cell key={x.key} b={data[x.key]} />
              ))}
            </tr>
          </tbody>
        </Table>

        <Table>
          <thead>
            <tr>
              <Th>Tarif (butun davr)</Th>
              {data.providers.map((p) => (
                <Th key={p.provider}>{p.label}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tariffs.map((t) => (
              <tr key={t.tariff}>
                <Td>{t.label}</Td>
                {data.providers.map((p) => {
                  const own = p.byTariff.find((x) => x.tariff === t.tariff) ?? { count: 0, revenue: 0 };
                  return <Cell key={p.provider} b={own} />;
                })}
              </tr>
            ))}
          </tbody>
        </Table>

        <p className="text-xs text-muted-foreground" data-testid="online-revenue-test-note">
          {data.testUsers > 0
            ? `Sinov toʻlovlari hisobga olinmagan: ${formatNumber(data.excludedTest.count)} ta, ${formatSom(data.excludedTest.revenue)} (PAYME_TEST_USERS: ${data.testUsers} ta foydalanuvchi).`
            : "PAYME_TEST_USERS boʻsh — sinov toʻlovlari ham daromadga qoʻshilgan."}{" "}
          Faqat toʻlangan buyurtmalar; qaytarilgani hisobga olinmaydi.
        </p>
      </div>
    </Panel>
  );
}
