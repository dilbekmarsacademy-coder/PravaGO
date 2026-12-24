import { Suspense } from "react";
import ReferenceView from "@/components/kabinet/reference/ReferenceView";

// Qoidalar va belgilar — barcha kirgan foydalanuvchilarga bepul (obuna talab qilinmaydi).
export default function ReferencePage() {
  return (
    <Suspense fallback={<div className="skeleton-shimmer h-40 rounded-2xl" aria-hidden />}>
      <ReferenceView />
    </Suspense>
  );
}
