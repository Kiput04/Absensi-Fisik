// Entry point untuk Vercel Functions. Express tidak perlu memanggil listen()
// di serverless: Vercel yang meneruskan request ke app ini.
import app from '../src/app.js';

export default app;
