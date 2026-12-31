import { deliveryUrl, signUpload } from "@/server/cloudinary";
import { mobileRoute, reply } from "@/server/mobile";
import { rateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

/** A one-off signature to send one photo of homework straight to Cloudinary, and the address it will then have. */
export const POST = mobileRoute(async (_req, _params, user) => {
  if (!(await rateLimit(`worksign:${user.id}`, 30, 3600)).ok) return reply({ code: "rateLimited" }, 429);
  const signed = signUpload("work", user.id);
  if (!signed) return reply({ code: "noStorage" }, 503);
  return reply({ ...signed, delivery: deliveryUrl("work", user.id, signed.fields.public_id) });
});
