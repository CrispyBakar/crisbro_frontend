import { validBannerDestination } from "@/lib/safe-url";
import { z } from "zod";

export const createBannerSchema = z.object({
  title: z
    .string({ error: "Title is required" })
    .trim()
    .min(1, "Title is required"),
  status: z.enum(["active", "inactive"]).default("inactive"),
  type: z.enum(["default", "campaign"]).default("campaign"),
  start_date: z.string().optional(),
  end_date: z.string().optional(),
  start_time: z.string().optional(),
  end_time: z.string().optional(),
  redirect_type: z
    .enum(["disable", "internal", "external", "orderulang"])
    .default("disable"),
  url: z.string().optional(),
}).superRefine((values, ctx) => {
  if (!validBannerDestination(values.redirect_type, values.url)) ctx.addIssue({ code: "custom", path: ["url"], message: "Tautan tidak aman. Gunakan halaman internal atau URL HTTPS tanpa kredensial." });
});

export type CreateBannerValues = z.infer<typeof createBannerSchema>;
