-- CreateEnum
CREATE TYPE "MeetingStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'CLOSED');

-- CreateEnum
CREATE TYPE "MeetingPosterMode" AS ENUM ('GENERATED', 'UPLOADED');

-- CreateTable
CREATE TABLE "meetings" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "theme" TEXT NOT NULL,
    "series_name" TEXT NOT NULL,
    "starts_at" TIMESTAMP(3) NOT NULL,
    "platform" TEXT NOT NULL,
    "meeting_url" TEXT NOT NULL,
    "poster_mode" "MeetingPosterMode" NOT NULL DEFAULT 'GENERATED',
    "poster_url" TEXT,
    "footer_social" TEXT,
    "footer_phone" TEXT,
    "footer_email" TEXT,
    "status" "MeetingStatus" NOT NULL DEFAULT 'DRAFT',
    "created_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "meetings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meeting_speakers" (
    "id" TEXT NOT NULL,
    "meeting_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "credentials" TEXT,
    "role" TEXT NOT NULL,
    "photo_url" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "meeting_speakers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meeting_registrations" (
    "id" TEXT NOT NULL,
    "meeting_id" TEXT NOT NULL,
    "full_name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "join_intent" TEXT NOT NULL DEFAULT 'now',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "meeting_registrations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "meetings_slug_key" ON "meetings"("slug");

-- CreateIndex
CREATE INDEX "meetings_status_idx" ON "meetings"("status");

-- CreateIndex
CREATE INDEX "meetings_starts_at_idx" ON "meetings"("starts_at");

-- CreateIndex
CREATE INDEX "meeting_speakers_meeting_id_order_idx" ON "meeting_speakers"("meeting_id", "order");

-- CreateIndex
CREATE INDEX "meeting_registrations_meeting_id_created_at_idx" ON "meeting_registrations"("meeting_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "meeting_registrations_meeting_id_email_key" ON "meeting_registrations"("meeting_id", "email");

-- AddForeignKey
ALTER TABLE "meeting_speakers" ADD CONSTRAINT "meeting_speakers_meeting_id_fkey" FOREIGN KEY ("meeting_id") REFERENCES "meetings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meeting_registrations" ADD CONSTRAINT "meeting_registrations_meeting_id_fkey" FOREIGN KEY ("meeting_id") REFERENCES "meetings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

