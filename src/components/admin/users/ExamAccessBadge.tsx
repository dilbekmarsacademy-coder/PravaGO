import { formatDateTime } from "@/lib/admin/format";
import { Badge } from "@/components/shared/Badge";

/** Ro'yxatlarda: yakuniy imtihon admin tomonidan shaxsan ochilgan. */
export function ExamAccessBadge({ expiresAt }: { expiresAt: string | null }) {
  return (
    <Badge tone="warning" data-testid="exam-access-badge">
      <span title={expiresAt ? `${formatDateTime(expiresAt)} gacha` : "Admin yopgunicha"}>Imtihon ochilgan</span>
    </Badge>
  );
}
