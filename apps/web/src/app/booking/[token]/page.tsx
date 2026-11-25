import { Suspense } from "react";
import { ManageBookingPage } from "@/components/booking/manage-booking-page";
import { BookingPageSkeleton } from "@/components/booking/status-cards";

export default function ManageBookingRoute() {
  // The page reads the token from the URL, which is only known at request time.
  return (
    <Suspense fallback={<BookingPageSkeleton narrow />}>
      <ManageBookingPage />
    </Suspense>
  );
}
