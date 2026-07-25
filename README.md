# Solar Cloudflare Worker

<!-- dash-content-start -->

Testing the use of a **Cloudflare Worker** as the end point for holding solar information to display on our web pages using their free tier.

## How It Works

The worker is a simple end point that will be called by our own website to display data from 'n' days if it is available.  Will use the static option to store data within the worker, if it's lost it doesn't matter.

The worker is protected by a USER_TOKEN secret to stop anyone just accessing the URL.  This worker can store and return solar information.  It also has a very simple rate limiter using the callers IP address.

Used this [guide](https://developers.cloudflare.com/workers/get-started/guide/) to get me started.  Was inspired to have a look by a reddit post on the ESP32 sub-reddit, their project code is available [here](https://github.com/Pixvi/esp32-alarm-gateway).

Used 'Postman' for testing.

## Getting Started

Create the project
   ```bash
   npm create cloudflare@latest -- bindicator-worker
   ```

Install Wrangler in your Worker project
   ```bash
   npm i -D wrangler@latest
   ```

Deploy the project locally, the USER_TOKEN secret is stored locally in .dev.vars 
   ```bash
   npx wrangler dev
   ```

## Deploying To Production

Login to Cloudflare
   ```bash
   npx wrangler login
   ```

Create the USER_TOKEN secret on Cloudflare
   ```bash
   npx wrangler secret put USER_TOKEN
   ```

Deploy the project to Cloudflare
   ```bash
   npx wrangler deploy
   ```

Monitor the worker live
   ```bash
   npx wrangler tail
   ```

Update Wrangler
   ```bash
   npm i -D wrangler@latest
   ```
   