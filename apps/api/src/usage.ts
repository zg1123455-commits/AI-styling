import { PrismaClient } from "@prisma/client";
import { Queue, Worker } from "bullmq";
import type { UsageEvent } from "./app";

// Never enqueue the request body, model response, or user-provided text.
export async function openUsage(redisUrl?: string) {
  const db = new PrismaClient();
  await db.$connect();
  await db.usage.count();
  const write = async (data: UsageEvent) => {
    await db.usage.upsert({ where: { id: data.id }, create: data, update: {} });
  };
  if (!redisUrl) return { record: write, close: () => db.$disconnect() };
  const connection = { url: redisUrl };
  const name = "lookmuse-usage";
  const queue = new Queue<UsageEvent>(name, {
    connection,
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: true,
      removeOnFail: 500,
    },
  });
  const worker = new Worker<UsageEvent>(name, (job) => write(job.data), {
    connection,
  });
  queue.on("error", () => console.error("用量队列连接失败"));
  worker.on("error", () => console.error("用量处理器连接失败"));
  worker.on("failed", () => console.error("用量记录写入失败"));
  await Promise.all([worker.waitUntilReady(), queue.waitUntilReady()]);
  return {
    record: async (event: UsageEvent) => {
      await queue.add("record", event, { jobId: event.id });
    },
    close: async () => {
      await worker.close();
      await queue.close();
      await db.$disconnect();
    },
  };
}
