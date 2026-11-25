"use client";

import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense } from "react";
import { LeadDetailView } from "@/components/crm/lead-detail";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

function LeadPageInner() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Button asChild variant="ghost" size="sm" className="self-start">
        <Link href="/app/leads">
          <ArrowLeftIcon />
          All leads
        </Link>
      </Button>
      <Card>
        <CardContent>
          <LeadDetailView leadId={id} onDeleted={() => router.replace("/app/leads")} />
        </CardContent>
      </Card>
    </div>
  );
}

export default function LeadPage() {
  return (
    <Suspense>
      <LeadPageInner />
    </Suspense>
  );
}
