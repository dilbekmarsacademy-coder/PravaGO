"use client";

import { use } from "react";
import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";
import TicketReview from "@/components/admin/new-tests/TicketReview";

export default function AdminTicketReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <>
      <Link href="/admin/new-tests" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" /> Yangi testlar
      </Link>
      <TicketReview ticketId={id} />
    </>
  );
}
