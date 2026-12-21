import { z } from "zod";

export default {
  "invoice.create": z.object({ orderId: z.string() }),
  "email.send": z.object({
    to: z.string(),
    template: z.enum(["welcome", "reset"]),
  }),
};
