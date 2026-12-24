import { createApp } from "./app";
import { openUsage } from "./usage";

async function main() {
  const { DATABASE_URL, REDIS_URL, QWEN_API_KEY, DEEPSEEK_API_KEY } =
    process.env;
  if (REDIS_URL && !DATABASE_URL)
    throw Error("REDIS_URL requires DATABASE_URL");
  const usage = DATABASE_URL ? await openUsage(REDIS_URL) : undefined;
  const app = await createApp({
    key: QWEN_API_KEY?.trim(),
    visionKey: DEEPSEEK_API_KEY?.trim(),
    record: usage?.record,
  });
  await app.listen(3100, "127.0.0.1");
  console.log("LookMuse API http://127.0.0.1:3100");
  const close = async () => {
    await app.close();
    await usage?.close();
  };
  process.once("SIGINT", close);
  process.once("SIGTERM", close);
}
main().catch(() => {
  console.error("API 启动失败，请检查 3100 端口、数据库迁移及 Redis 配置。");
  process.exit(1);
});
