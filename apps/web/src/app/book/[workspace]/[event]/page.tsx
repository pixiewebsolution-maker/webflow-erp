import { Suspense } from "react";
import { PublicBookingPage } from "@/components/booking/public-booking-page";
import { BookingPageSkeleton } from "@/components/booking/status-cards";

export default function BookPage() {
  // The page reads the URL (slugs, ?embed=1), which is only known at request time.
  return (
    <Suspense fallback={<BookingPageSkeleton />}>
      <PublicBookingPage />
    </Suspense>
  );
}
