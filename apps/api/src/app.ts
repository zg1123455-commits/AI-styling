import "reflect-metadata";
import {
  Controller,
  Get,
  Post,
  Module,
  Inject,
  Req,
  Res,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { json, type Request, type Response, type NextFunction } from "express";
import { parseInput } from "./input";
import { Problem, validImage, MB } from "./http";
import { analyze, review } from "./deepseek";
import { edit, optimize } from "./qwen";
import type { Status } from "../../../packages/shared/contracts";
import { randomUUID } from "node:crypto";

export type UsageEvent = {
  id: string;
  operation: "edit" | "analyze" | "optimize" | "review";
  status: number;
  durationMs: number;
  createdAt: Date;
};
type Config = {
  key?: string;
  visionKey?: string;
  call?: typeof fetch;
  timeoutMs?: number;
  record?: (event: UsageEvent) => Promise<void>;
};
@Controller("api")
class StudioController {
  private recent: number[] = [];
  private active = 0;
  constructor(@Inject("config") private readonly config: Config) {}
  @Get("status")
  status(): Status {
    return {
      configured: !!this.config.key,
      analysisConfigured: !!this.config.visionKey,
    };
  }

  @Post("edit")
  editLook(@Req() req: Request, @Res() res: Response) {
    return this.run("edit", req, res);
  }
  @Post("analyze")
  analyzePhoto(@Req() req: Request, @Res() res: Response) {
    return this.run("analyze", req, res);
  }
  @Post("optimize")
  optimizePhoto(@Req() req: Request, @Res() res: Response) {
    return this.run("optimize", req, res);
  }

  @Post("review")
  reviewPhoto(@Req() req: Request, @Res() res: Response) {
    return this.run("review", req, res);
  }
  private async run(
    operation: UsageEvent["operation"],
    req: Request,
    res: Response,
  ) {
    const analyzing = operation === "analyze" || operation === "review";
    const { call = fetch, timeoutMs = 180000, record } = this.config;
    const key = analyzing ? this.config.visionKey : this.config.key;
    try {
      if (!key)
        throw new Problem(
          503,
          analyzing
            ? "尚未配置 DeepSeek 密钥。"
            : "尚未配置千问密钥，请使用示例体验。",
        );
      const params = parseInput(req.body, operation !== "edit");
      if (
        operation === "optimize" &&
        (!params.brief || params.brief.mode === "original")
      )
        throw new Problem(400, "请选择智能优化或专业写真。");
      if (
        operation === "review" &&
        (![1, 2].includes(req.body.attempt) ||
          !validImage(req.body.reference, 5 * MB))
      )
        throw new Problem(400, "底片或评分轮次无效。");
      if (operation === "optimize" && req.body.corrections !== undefined) {
        if (
          typeof req.body.corrections !== "string" ||
          req.body.corrections.length > 600
        )
          throw new Problem(400, "修正建议无效。");
        params.corrections = req.body.corrections;
      }
      const now = Date.now();
      this.recent = this.recent.filter((t) => now - t < 60000);
      if (this.active >= 4 || this.recent.length >= 24)
        throw new Problem(429, "生成任务已满，请稍后再试。");
      this.recent.push(now);
      this.active++;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const abort = () => controller.abort();
      res.once("close", abort);
      let status = 200;
      try {
        const result =
          "makeup" in params
            ? { image: await edit(params, key, call, controller.signal) }
            : operation === "review"
              ? {
                  review: await review(
                    params,
                    req.body.reference,
                    key,
                    call,
                    controller.signal,
                  ),
                }
              : operation === "optimize"
                ? {
                    image: await optimize(params, key, call, controller.signal),
                  }
                : {
                    profile: await analyze(
                      params,
                      key,
                      call,
                      controller.signal,
                    ),
                  };
        res.status(200).json(result);
      } catch (e) {
        const error = controller.signal.aborted
          ? new Problem(504, "请求超时，请稍后重试。")
          : e instanceof Problem
            ? e
            : new Problem(502, "无法获取模型结果，请稍后重试。");
        status = error.status;
        throw error;
      } finally {
        clearTimeout(timer);
        res.off("close", abort);
        this.active--;
        void record?.({
          id: randomUUID(),
          operation,
          status,
          durationMs: Date.now() - now,
          createdAt: new Date(now),
        }).catch(() => console.error("用量记录失败"));
      }
    } catch (e) {
      const error =
        e instanceof Problem ? e : new Problem(500, "请求处理失败。");
      if (!res.destroyed && !res.headersSent)
        res.status(error.status).json({ error: error.message });
    }
  }
}
@Module({})
class ApiModule {}
export async function createApp(config: Config) {
  const app = await NestFactory.create(
    {
      module: ApiModule,
      controllers: [StudioController],
      providers: [{ provide: "config", useValue: config }],
    },
    { bodyParser: false, logger: false, abortOnError: false },
  );
  const editParser = json({ limit: "14mb", inflate: false });
  const singleParser = json({ limit: "7mb", inflate: false });
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.set({
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
    });
    if (req.method !== "POST") return next();
    const origin = req.headers.origin;
    if (
      origin &&
      ![
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:3100",
      ].includes(origin)
    )
      return res.status(403).json({ error: "请从本站发起请求。" });
    if (!req.is("application/json"))
      return res.status(415).json({ error: "请求必须为 JSON。" });
    const parser = /^\/api\/(?:edit|review)\/?$/i.test(req.path)
      ? editParser
      : singleParser;
    parser(req, res, (err?: { status: number }) => {
      if (err)
        return res.status(err.status || 400).json({
          error: err.status === 413 ? "照片过大。" : "无法读取请求内容。",
        });
      next();
    });
  });
  app.getHttpServer().requestTimeout = 30000;
  return app;
}
