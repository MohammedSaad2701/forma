# FORMA API

Run `npm ci`, then `npm start` from backend. Use `npm run dev` for automatic
restarts and `npm test` for integration tests. Open the storefront on port
3000. The API binds to `0.0.0.0` and defaults to port 3001.

## MongoDB

For local development without Atlas, start MongoDB before starting the API. On this Mac the Homebrew
service is already installed. The default URI is
`mongodb://127.0.0.1:27017/forma_store`. To use another MongoDB instance,
copy .env.example to .env and change MONGODB_URI, using your connection string. If the URI omits a database name, the API uses
`forma_store` on that server.
Keep credentials in backend/.env only.

At startup, missing products are inserted from products.json. The Dawson, Meridian
and Mori samples also get corrected photo colours if their original image and
finish names still match. Archive products with `archived: true` to keep them hidden. The accounts
collection holds password hashes, session digests, cart quantities and favorites.
Guest documents expire automatically. The orders and subscribers collections
hold order history and newsletter subscriptions. Tests create and remove
isolated databases on the local MongoDB instance.

Signup immediately signs in with email and password. No email is sent. Passwords
use salted scrypt hashes. The server stores session token digests and issues an
HTTP-only cookie for 14 days. Signing in combines the guest's cart and favorites
with the account's items. Signing out revokes the current session. Guest selections
expire with the session.

## Optional backend .env

- MONGODB_URI selects the database connection.
- PORT changes the API port. Update the Vite proxy to match.
- APP_ORIGIN sets the exact browser origin, including scheme and port.
- NODE_ENV=production enables secure cookies. Use HTTPS and set APP_ORIGIN.
- RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET enable checkout. Use test credentials for
  development. Both values belong in the backend environment.

Checkout requires login. Order totals are calculated from database prices in paise.
The callback verifies the checkout signature and records the payment ID.
Payment submitted does not establish capture or settlement. Verify capture with
the payment provider before fulfillment. No automatic fulfillment is configured.

## Sample catalog

Run `npm run seed` from backend to refresh the 64 sample products in MongoDB.
This replaces records matching sample IDs, including prices, and archives the
four retired accessory samples. Other IDs, accounts, and past orders are preserved.
Prices are in rupees. Each product has a display subcategory, material, colors,
size, and an array of filterable features. Put the photographed finish first
in `colors`. The storefront uses that swatch for filtering and sorting.

## Forma Vision

With no API key, the storefront offers a fixed Cloud Sofa example and local
photo viewing. To enable generation, set `OPENAI_API_KEY` in the backend
environment (Render Environment or local backend/.env) and restart the API.
Use a billed OpenAI project with image access. Keep the key out of Vite and Git.
`OPENAI_IMAGE_MODEL` defaults to `gpt-image-2`. The backend sends the room
and catalogue reference to the [OpenAI Images edit endpoint](https://developers.openai.com/api/docs/guides/image-generation/).
When deployed separately, set APP_ORIGIN to the storefront origin that hosts
the product images. The local monorepo uses frontend/public directly.

The client downsizes a photo before sending it when the shopper selects
Generate preview. POST /api/vision accepts a productId and JPEG data URL.
The server decodes and re-encodes the photo in memory, starts an asynchronous
edit and returns a job ID. The original upload is never written to MongoDB.
GET /api/vision/:id only returns results to the originating session. MongoDB
expires jobs including the result after 15 minutes, with asynchronous TTL
cleanup. Provider data handling is separate. Reloading clears the tab's
comparison history. A server restart can interrupt generation.

Default limits are five preview requests per account (including a guest
account) and 50 per server process per hour. Limits are in memory and reset
on restart. Review these limits and API spending before public rollout.
