import { z } from 'zod'

// Fields shared by "new size" and "edit size" requests.
export const variantFields = {
  size_label: z.string().trim().min(1, 'Give the size a name, e.g. 100ml.').max(40),
  price: z.number().min(0).max(1_000_000),
  low_level: z.number().int().min(0).max(10_000).default(3),
  barcode: z.string().trim().max(60).nullish().transform(v => v || null),
  sku: z.string().trim().max(60).nullish().transform(v => v || null),
}
