import { deliveryUrl, signUpload } from "@/server/cloudinary";
import { mobileRoute, reply } from "@/server/mobile";
import { rateLimit } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

/** A one-off signature to send a new profile photo straight to Cloudinary, and the address it will then have. */
export const POST = mobileRoute(async (_req, _params, user) => {
  if (!(await rateLimit(`avatarsign:${user.id}`, 10, 3600)).ok) return reply({ code: "rateLimited" }, 429);
  const signed = signUpload("avatar", user.id);
  if (!signed) return reply({ code: "noStorage" }, 503);
  return reply({ ...signed, delivery: deliveryUrl("avatar", user.id, signed.fields.public_id) });
});
