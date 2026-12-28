-- CreateTable
CREATE TABLE "schedule_task" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "scheduled_at" TEXT NOT NULL,
    "target_kind" TEXT NOT NULL,
    "target_session_id" TEXT,
    "task_json" TEXT NOT NULL,
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL
);

-- CreateIndex
CREATE INDEX "idx_schedule_task_status_scheduled" ON "schedule_task"("status", "scheduled_at");

-- CreateIndex
CREATE INDEX "idx_schedule_task_target_session" ON "schedule_task"("target_session_id");
