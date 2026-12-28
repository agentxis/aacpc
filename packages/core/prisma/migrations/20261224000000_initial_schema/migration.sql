-- CreateTable
CREATE TABLE "session" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "agent_name" TEXT NOT NULL,
    "cwd" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "mode" TEXT,
    "model" TEXT,
    "modes_json" TEXT,
    "config_options_json" TEXT,
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL,
    "stop_reason" TEXT,
    "last_error" TEXT,
    "archived_at" TEXT,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "event_count" INTEGER NOT NULL DEFAULT 0,
    "last_seq" INTEGER NOT NULL DEFAULT 0
);

-- CreateTable
CREATE TABLE "session_event" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "session_id" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "at" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "text" TEXT,
    "data_json" TEXT,
    "message_id" TEXT,
    CONSTRAINT "session_event_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "session" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "workspace" (
    "path" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "created_at" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "kv" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value_json" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL
);

-- CreateIndex
CREATE INDEX "idx_session_updated_at" ON "session"("updated_at" DESC);

-- CreateIndex
CREATE INDEX "idx_session_cwd" ON "session"("cwd");

-- CreateIndex
CREATE INDEX "idx_session_agent_status" ON "session"("agent_name", "status");

-- CreateIndex
CREATE UNIQUE INDEX "session_event_session_id_seq_unique" ON "session_event"("session_id", "seq");
