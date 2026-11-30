import { PORT } from './src/config.js';
import app from './src/app.js';

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Aplikasi absensi berjalan di http://localhost:${PORT}`);
});
