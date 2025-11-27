#!/usr/bin/env node

// Простой аудитор сайта по требованиям приватности/потребителя в Израиле
// Запуск: node audit.js https://example.com

const { JSDOM } = require("jsdom");

// ---------- вспомогательные функции ----------

async function fetchHtml(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Не удалось загрузить ${url}: ${res.status} ${res.statusText}`);
  }
  return await res.text();
}

function getDocument(html, url) {
  const dom = new JSDOM(html, { url });
  return dom.window.document;
}

function normalizeText(str) {
  return (str || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function findLinksByText(doc, texts) {
  const anchors = Array.from(doc.querySelectorAll("a"));
  const targets = texts.map(t => t.toLowerCase());
  return anchors.filter(a => {
    const txt = normalizeText(a.textContent);
    return targets.some(t => txt.includes(t));
  });
}

function findLinksByHrefPattern(doc, patterns) {
  const anchors = Array.from(doc.querySelectorAll("a[href]"));
  return anchors.filter(a => {
    const href = a.getAttribute("href") || "";
    return patterns.some(p => href.toLowerCase().includes(p.toLowerCase()));
  });
}

function result(status, id, message, details = "") {
  return { status, id, message, details };
}

// ---------- правила проверки ----------

async function checkHttps(url) {
  const ok = url.startsWith("https://");
  if (ok) {
    return result("PASS", "https", "Сайт открывается по HTTPS.");
  }
  return result(
    "FAIL",
    "https",
    "Сайт не открывается по HTTPS.",
    "Рекомендуется настроить HTTPS (TLS) для соответствия требованиям безопасности данных."
  );
}

async function checkPolicyLinks(doc, baseUrl) {
  const results = [];

  // 1. Политика конфиденциальности
  const privacyByText = findLinksByText(doc, [
    "מדיניות פרטיות",
    "privacy policy",
    "политика конфиденциальности"
  ]);
  const privacyByHref = findLinksByHrefPattern(doc, [
    "privacy",
    "מדיניות-פרטיות"
  ]);
  if (privacyByText.length || privacyByHref.length) {
    results.push(
      result(
        "PASS",
        "privacy_policy",
        "Найдена ссылка на политику конфиденциальности (מדיניות פרטיות / Privacy Policy).",
        listLinks(privacyByText.concat(privacyByHref), baseUrl)
      )
    );
  } else {
    results.push(
      result(
        "FAIL",
        "privacy_policy",
        "Не найдена явная ссылка на политику конфиденциальности (מדיניות פרטיות / Privacy Policy).",
        "Рекомендуется добавить отдельную страницу 'מדיניות פרטיות' и ссылку в футере."
      )
    );
  }

  // 2. תקנון / Условия использования
  const termsByText = findLinksByText(doc, [
    "תקנון",
    "תנאי שימוש",
    "terms of use",
    "terms & conditions",
    "условия использования"
  ]);
  const termsByHref = findLinksByHrefPattern(doc, [
    "terms",
    "תקנון"
  ]);
  if (termsByText.length || termsByHref.length) {
    results.push(
      result(
        "PASS",
        "terms",
        "Найдена ссылка на תקנון / Условия использования.",
        listLinks(termsByText.concat(termsByHref), baseUrl)
      )
    );
  } else {
    results.push(
      result(
        "WARN",
        "terms",
        "Не найдена явная ссылка на תקנון / Условия использования.",
        "Для дистанционных сделок через сайт очень рекомендуется отдельная страница с תנאי שימוש / תקנון."
      )
    );
  }

  // 3. ביטול עסקה
  const cancelByText = findLinksByText(doc, [
    "ביטול עסקה",
    "отмена сделки",
    "cancel order",
    "cancellation"
  ]);
  const cancelByHref = findLinksByHrefPattern(doc, [
    "ביטול-עסקה",
    "cancel",
    "cancellation"
  ]);
  if (cancelByText.length || cancelByHref.length) {
    results.push(
      result(
        "PASS",
        "cancelation",
        "Найдена ссылка на страницу/форму отмены сделки (ביטול עסקה).",
        listLinks(cancelByText.concat(cancelByHref), baseUrl)
      )
    );
  } else {
    results.push(
      result(
        "WARN",
        "cancelation",
        "Не найдена явная ссылка на ביטול עסקה.",
        "Закон о защите прав потребителя требует явную и доступную опцию отмены дистанционной сделки – рекомендуется добавить ссылку 'ביטול עסקה' в футер/меню."
      )
    );
  }

  // 4. הצהרת נגישות
  const accByText = findLinksByText(doc, [
    "הצהרת נגישות",
    "декларация о доступности",
    "accessibility statement"
  ]);
  const accByHref = findLinksByHrefPattern(doc, [
    "נגישות",
    "accessibility"
  ]);
  if (accByText.length || accByHref.length) {
    results.push(
      result(
        "PASS",
        "accessibility",
        "Найдена ссылка на הצהרת נגישות / Accessibility Statement.",
        listLinks(accByText.concat(accByHref), baseUrl)
      )
    );
  } else {
    results.push(
      result(
        "WARN",
        "accessibility",
        "Не найдена явная ссылка на הצהרת נגישות / Accessibility Statement.",
        "Для большинства коммерческих сайтов в Израиле требуется доступность по תקן 5568 – стоит добавить страницу 'הצהרת נגישות'."
      )
    );
  }

  return results;
}

function listLinks(anchors, baseUrl) {
  if (!anchors.length) return "";
  const uniq = [];
  const seen = new Set();
  for (const a of anchors) {
    const text = normalizeText(a.textContent);
    const href = a.getAttribute("href") || "";
    const key = text + "|" + href;
    if (!seen.has(key)) {
      seen.add(key);
      const abs = new URL(href, baseUrl).href;
      uniq.push(`- text: "${text || "(no text)"}", href: ${abs}`);
    }
  }
  return uniq.join("\n");
}

async function checkCookies(doc) {
  const html = doc.documentElement.outerHTML.toLowerCase();

  const patterns = [
    "cookie",
    "cookies",
    "קוקיז",
    "עוגיות",
    "cookie-consent",
    "cookie_banner",
    "cookie-banner"
  ];

  const found = patterns.some(p => html.includes(p.toLowerCase()));

  if (found) {
    return result(
      "PASS",
      "cookies",
      "На сайте обнаружены упоминания cookies / cookie consent.",
      "Тем не менее, рекомендуется проверить текст баннера и логику согласий вручную."
    );
  }

  return result(
    "WARN",
    "cookies",
    "Не найдено явных упоминаний cookies / cookie consent на странице.",
    "Возможно, cookie-баннер реализован скриптом после взаимодействия, или его действительно нет. Рекомендуется проверить вручную и при необходимости добавить баннер и политику cookies."
  );
}

async function checkFormsAndConsents(doc) {
  const forms = Array.from(doc.querySelectorAll("form"));
  if (!forms.length) {
    return result(
      "INFO",
      "forms",
      "На главной странице не обнаружено форм.",
      "Проверьте страницы оформления заказа/регистрации отдельно."
    );
  }

  const details = [];
  let anyContactForm = false;
  let anyConsentCheckbox = false;

  forms.forEach((form, idx) => {
    const action = form.getAttribute("action") || "";
    const inputs = Array.from(form.querySelectorAll("input, textarea, select"));
    const hasEmail = inputs.some(i =>
      ["email"].includes((i.getAttribute("type") || "").toLowerCase()) ||
      (i.getAttribute("name") || "").toLowerCase().includes("email")
    );
    const hasPhone = inputs.some(i =>
      (i.getAttribute("name") || "").toLowerCase().includes("phone") ||
      (i.getAttribute("name") || "").toLowerCase().includes("טל")
    );
    const hasName = inputs.some(i =>
      (i.getAttribute("name") || "").toLowerCase().includes("name") ||
      (i.getAttribute("name") || "").includes("שם")
    );

    const isContactOrLead = hasEmail || hasPhone || hasName;
    if (isContactOrLead) anyContactForm = true;

    const checkboxes = inputs.filter(i => (i.getAttribute("type") || "").toLowerCase() === "checkbox");
    let checkboxText = "";

    if (checkboxes.length) {
      anyConsentCheckbox = true;
      checkboxText = checkboxes
        .map(cb => {
          // попытка взять текст label
          const id = cb.getAttribute("id");
          let labelText = "";
          if (id) {
            const label = doc.querySelector(`label[for="${id}"]`);
            if (label) labelText = normalizeText(label.textContent);
          }
          if (!labelText) {
            const parentLabel = cb.closest("label");
            if (parentLabel) labelText = normalizeText(parentLabel.textContent);
          }
          return labelText || "(checkbox без текста)";
        })
        .join(" | ");
    }

    details.push(
      [
        `Форма #${idx + 1}`,
        `action: ${action || "(нет)"}`,
        `email: ${hasEmail ? "да" : "нет"}`,
        `phone: ${hasPhone ? "да" : "нет"}`,
        `name: ${hasName ? "да" : "нет"}`,
        `checkboxes: ${checkboxes.length} ${checkboxText ? " | " + checkboxText : ""}`
      ].join("\n")
    );
  });

  if (anyContactForm && !anyConsentCheckbox) {
    return result(
      "WARN",
      "forms_consents",
      "Обнаружены формы с контактными данными, но не найдено чекбоксов согласия на маркетинговую рассылку.",
      "Для соответствия חוק הספאם и תיקון 13 рекомендуется добавить явные чекбоксы согласия на ди⁠вор פרסומי (opt-in) и фиксировать согласия.\n\nДетали форм:\n" +
        details.join("\n\n")
    );
  }

  return result(
    "INFO",
    "forms_consents",
    "Формы на главной странице проанализированы.",
    "Детали форм:\n" + details.join("\n\n")
  );
}

// ---------- основной запуск ----------

async function main() {
  const url = process.argv[2];
  if (!url) {
    console.error("Использование: node audit.js https://example.com");
    process.exit(1);
  }

  try {
    console.log(`Аудит сайта: ${url}\n`);

    const httpsRes = await checkHttps(url);

    const html = await fetchHtml(url);
    const doc = getDocument(html, url);

    const policyResults = await checkPolicyLinks(doc, url);
    const cookiesRes = await checkCookies(doc);
    const formsRes = await checkFormsAndConsents(doc);

    const all = [httpsRes, ...policyResults, cookiesRes, formsRes];

    const order = { FAIL: 0, WARN: 1, PASS: 2, INFO: 3 };
    all.sort((a, b) => order[a.status] - order[b.status]);

    all.forEach(r => {
      const icon =
        r.status === "PASS" ? "✅" :
        r.status === "WARN" ? "⚠️" :
        r.status === "FAIL" ? "❌" :
        "ℹ️";

      console.log(`${icon} [${r.status}] ${r.id}: ${r.message}`);
      if (r.details) {
        console.log(r.details);
      }
      console.log("------------------------------------------------------------");
    });

  } catch (err) {
    console.error("Ошибка при аудите:", err.message);
    process.exit(1);
  }
}

main();
