# CampusCart

Buy and sell college essentials with Wishlist, Add to Cart, Meesho-style Buy Now checkout, **Cash on Delivery / UPI / Paytm**, and Gmail SMTP password reset with 6-digit codes.

Made by Naaz Parween.

## Deploy to Netlify (from GitHub)

1. Push this repository to your GitHub account.
2. Go to [Netlify](https://app.netlify.com/) -> **Add new site** -> **Import an existing project** -> select your GitHub repo.
3. Netlify reads `netlify.toml` automatically:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
   - **Functions directory:** `netlify/functions`
4. Open **Site configuration -> Environment variables** and add:
   - `SMTP_HOST` = `smtp.gmail.com`
   - `SMTP_PORT` = `465`
   - `SMTP_USER` = your Gmail address
   - `SMTP_PASSWORD` = your Gmail **App Password**
   - `MAIL_FROM` = your Gmail address
   - `UPI_ID` = `********44@ptyes`
   - `SESSION_SECRET` = any long random string
5. Click **Deploy site** — you will get your own clean `https://<your-site>.netlify.app` live link with zero extra servers needed.

### Optional External Backend
If you later host `server.ts` on Render or Railway with a central shared database, set `BACKEND_API_URL` in Netlify Environment Variables to proxy all `/api/*` requests there automatically.
