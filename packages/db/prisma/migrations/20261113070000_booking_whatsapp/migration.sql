-- WhatsApp the invitee about this booking.
ALTER TABLE "Booking" ADD COLUMN "notifyWhatsapp" BOOLEAN NOT NULL DEFAULT false;
