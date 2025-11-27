// server.js
// Простой веб-интерфейс для audit.js

const express = require("express");
const path = require("path");
const { execFile } = require("child_process");

const app = express();
const PORT = process.env.PORT || 3000;


// Раздаём статические файлы из папки "public"
app.use(express.static(path.join(__dirname, "public")));

// API-эндпоинт: /api/audit?url=...
app.get("/api/audit", (req, res) => {
  const url = req.query.url;

  if (!url) {
    return res.status(400).json({ error: "Не передан параметр url" });
  }

  // Запускаем audit.js как отдельный процесс
  const auditScript = path.join(__dirname, "audit.js");

  execFile(
    "node",
    [auditScript, url],
    { timeout: 30000 }, // 30 секунд на выполнение
    (error, stdout, stderr) => {
      if (error) {
        return res.status(500).json({
          error: error.message,
          stdout,
          stderr,
        });
      }

      res.json({ output: stdout });
    }
  );
});

// Запуск сервера
app.listen(PORT, () => {
  console.log(`Сервер запущен: http://localhost:${PORT}`);
});
