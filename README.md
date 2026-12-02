# ONE-LINE Store — Updated ecommerce project

A React + Express + MongoDB marketplace starter for Pakistan. It includes a premium responsive storefront, cart, customer accounts, seller applications and admin approval, product listing with multiple photos and one video, item numbers, stock, discount pricing, WhatsApp contact, COD checkout, and address-based delivery quoting.

## Important before launch

This is a working starter/MVP, not a finished Daraz/Amazon-scale platform. Review and security-test it before taking real orders. The online-payment option is intentionally a placeholder: it creates an order marked pending but **does not collect money** until you integrate a Pakistan-supported payment gateway and verify its payment callback. Do not tell customers an online payment succeeded until the gateway confirms it.

The included delivery calculation geocodes the customer's home address on the server using OpenStreetMap Nominatim and calculates straight-line distance from the store point. It is an estimate, not road distance. Configure your actual store latitude/longitude. For commercial production, replace the demo geocoder with a supported provider (for example Google Maps Platform or another provider), follow its terms/rate limits, and consider routing distance rather than straight-line distance. Address lookup requires internet access.

## Requirements

- Node.js 20 LTS or newer
- npm
- MongoDB local installation or MongoDB Atlas database
- Internet connection for address lookup and Google Fonts

## 1. Install

Open a terminal in the extracted `ONE-LINE-Store-Fixed` folder:

```bash
npm install
```

Create environment files:

**Windows PowerShell**
```powershell
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

**macOS/Linux**
```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Edit `backend/.env`:
- `MONGODB_URI`: your local MongoDB URL or Atlas connection string
- `JWT_SECRET`: a long random secret
- `ADMIN_EMAIL` and `ADMIN_PASSWORD`: initial administrator login
- `STORE_LAT` and `STORE_LNG`: your actual dispatch/store coordinates
- `STORE_WHATSAPP`: store contact number, international format, digits only
- delivery base fee and per-kilometre rate in PKR

Never upload `.env` files to GitHub.

## 2. Run locally

```bash
npm run dev
```

- Store frontend: http://localhost:5173
- API health check: http://localhost:5000/api/health

The first backend start creates the admin account using `ADMIN_EMAIL` and `ADMIN_PASSWORD` if it does not already exist. Change the example password immediately and use a unique secret.

## 3. Admin and seller workflow

1. Sign up and tick “I want to apply as a seller”.
2. Seller application is stored as `pending`.
3. Admin signs in using the configured admin account.
4. Admin approval endpoints:
   - `GET /api/admin/sellers`
   - `PATCH /api/admin/sellers/:id` with JSON `{ "status": "approved" }` or `{ "status": "rejected" }`
5. Only approved sellers can create, update or remove their own listings. Admin can manage all listings.

For quick admin approval, use an API client such as Postman or Thunder Client:
- Set `Authorization: Bearer YOUR_ADMIN_TOKEN`
- Send the PATCH request above.

## 4. Product media

Product creation endpoint:
`POST /api/products` as `multipart/form-data`

Fields: `title`, `description`, `category`, `itemNumber`, `price`, `discountPrice`, `stock`, `images` (up to 6 files), `video` (one file). Files are stored in `backend/uploads` for local development.

For deployment, use Cloudinary or object storage rather than local disk because many hosting platforms have ephemeral filesystems. Add file type validation, malware scanning, size limits and image/video transformations before production.

## 5. Delivery rules

Checkout asks for full name, phone, city and home address; landmark is optional. Customers do not enter GPS coordinates. The backend geocodes the address and:
- permits orders at or under `MAX_DELIVERY_KM` (default 50 km)
- rejects orders above the configured limit
- calculates a demo fee: `DELIVERY_BASE_FEE + (distance × DELIVERY_RATE_PER_KM)`

Distance is straight-line distance. It can differ from actual rider road distance. Test many addresses around your dispatch point before launch. Do not rely on geocoding as proof that an address is serviceable.

## 6. Payments

- COD is available in this starter.
- “Online payment” is displayed as a selectable method, but gateway integration is not included and no payment is captured. Integrate a provider available to your Pakistan business (such as a supported bank, JazzCash or Easypaisa merchant integration), create a payment intent/session server-side, validate signed callbacks/webhooks, and only mark an order paid after verified confirmation. Never store card numbers or CVV in this application.

## 7. Production checklist

- Use HTTPS and secure environment variables in your hosting dashboard.
- Configure MongoDB Atlas network access and backups.
- Move uploads to Cloudinary/S3-compatible object storage.
- Replace demo address geocoder and configure provider terms/rate limits.
- Use road-distance routing if delivery charges depend on rider route.
- Add gateway checkout, webhook signature verification, refunds and reconciliation.
- Add email/SMS/WhatsApp order notifications with customer consent.
- Add seller dashboards, order assignment, inventory reservation, returns, disputes, tax/invoice support and audit logs.
- Add rate limiting, request validation, CSRF strategy where applicable, security headers, structured logs, monitoring and automated tests.
- Review privacy policy, terms, seller agreement, refund policy and Pakistan legal/tax obligations.
- Test order concurrency and stock rollback; this starter keeps logic intentionally simple and is not a high-volume transaction engine.

## API overview

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Customer or seller application |
| POST | `/api/auth/login` | Sign in |
| GET | `/api/products` | Product catalogue |
| POST | `/api/products` | Create listing (approved seller/admin) |
| PATCH | `/api/products/:id` | Edit own listing/admin |
| DELETE | `/api/products/:id` | Soft-remove listing |
| POST | `/api/delivery/quote` | Address-based quote |
| POST | `/api/orders` | Place COD or pending-online order |
| GET | `/api/orders/mine` | Customer order history |
| GET | `/api/admin/sellers` | List seller applications |
| PATCH | `/api/admin/sellers/:id` | Approve/reject seller |
| GET | `/api/admin/orders` | Admin order list |

## Folder structure

```text
ONE-LINE-Professional/
  backend/
    delivery.js
    middleware.js
    models.js
    server.js
    uploads/
  frontend/
    src/App.jsx
    src/main.jsx
    src/style.css
    index.html
  package.json
  README.md
```


## Latest ONE-LINE product management and checkout updates

- Approved sellers and administrators have a dedicated **Manage items** page. Sellers see and manage only their own listings; administrators can manage all listings.
- The management page has a separate **Add new item** page, plus **Edit item** and **Delete item** controls. Delete uses a soft-delete/archive (`active=false`) so existing order history is not destroyed.
- Product pages show the original price and valid discount price together. Cart, checkout, order records, and order confirmation use the discounted selling price when a valid discount exists.
- The order confirmation now displays item subtotal, delivery charges, and total payable amount. The backend saves the delivery fee and total on the order.
- The management API is `GET /api/products/manage`; seller ownership and administrator permissions are enforced by the backend, not only by hiding buttons.

### Updating an existing deployment safely

1. Back up your current project folder and MongoDB database before replacing code.
2. Copy the updated `frontend/src/App.jsx`, `frontend/src/style.css`, `backend/server.js`, and `backend/models.js` into the matching locations in your project, or use this ZIP as the full starter project.
3. Keep your existing `backend/.env` and `frontend/.env` files. Do not replace them with the `.env.example` files.
4. Keep the same `MONGODB_URI` database name so your existing products and accounts remain available. The changes add optional order-item `originalPrice` snapshots; existing MongoDB documents do not need to be deleted or reset.
5. From the project folder run `npm install`, then `npm run dev`.

The online-payment option remains a placeholder until a real payment gateway and verified payment callbacks are integrated. Delivery fees are calculated by the configured server-side delivery quote service.
\n\n## Updates in this ZIP\n\n- Added a separate product search field above the product catalogue; it searches product title, category and item number and stays synchronized with the header search.\n- Made the ONE-LINE logo return to the home page from other app pages.\n- Fixed checkout so the delivery quote is requested automatically when Place order is pressed. Customers who need to sign in from the cart are returned to checkout after successful sign-in.\n- Existing product records and uploaded product media are not deleted by these frontend changes.\n
## Customer ratings, comments and delivery bill

- Customers sign in and can submit a 1–5 star rating plus a written comment on each product detail view.
- Each signed-in customer can update their own review for a product; reviews and ratings are stored in MongoDB with the product.
- Product cards and detail views show the average rating and review count.
- Checkout now always shows item subtotal, delivery-charge status, and the total bill. After a successful address quote, delivery rupees are added to the subtotal and the combined amount is shown on the Place Order button and order receipt.
- Delivery charge is collected as part of the displayed order total for Cash on Delivery. The online option remains a gateway placeholder until a payment provider is integrated.

Existing MongoDB products are not deleted or reset by these changes. The new `reviews` field is added as a normal schema field and starts empty for older products.
