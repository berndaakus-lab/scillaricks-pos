import { whatsapp } from '../lib/format'
import { getShop } from '../lib/shop'

/** What customers get while the shop is switched off. */
export async function Closed() {
  const shop = await getShop()
  return (
    <div className="mx-auto max-w-xl px-5 py-20 text-center">
      <h1 className="h-page">Opening soon</h1>
      <p className="mt-3 text-ink-500">Our online shop is not taking orders yet.{shop.address && ` You can visit us at ${shop.address}.`}</p>
      {shop.whatsapp && (
        <a className="btn-dark mt-6" href={whatsapp(shop.whatsapp, `Hello ${shop.name}, I have a question.`)} target="_blank" rel="noopener noreferrer">Ask us on WhatsApp</a>
      )}
    </div>
  )
}
