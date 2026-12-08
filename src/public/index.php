<?php
declare(strict_types=1);
header('Content-Type: text/html; charset=UTF-8');
header('X-Mrasim-Public-Shell: 1');
header('Cache-Control: no-cache');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: same-origin');
header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
?><!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0c2f27">
<meta name="description" content="مراسيم لإدارة القاعات والحجوزات والمناسبات">
<title>مراسيم | إدارة القاعات والمناسبات</title>
<link rel="manifest" href="./manifest.webmanifest">
<link rel="icon" href="./icons/icon-192.png">
<link rel="apple-touch-icon" href="./icons/apple-touch-icon.png">
<link rel="preload" href="./assets/cairo-ar.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="./css/base.css">
<link rel="stylesheet" href="./css/admin.css">
<link rel="stylesheet" href="./css/portals.css">
</head>
<body>
<a class="skip-link" href="#app">انتقل إلى المحتوى</a>
<main id="app" tabindex="-1" aria-busy="true">
 <div class="boot-screen">
  <div class="brand-mark" aria-hidden="true">م</div>
  <h1>مراسيم</h1><p role="status">جارٍ تحميل مساحة العمل</p>
 </div>
</main>
<dialog id="dialog" class="app-dialog" aria-labelledby="dialog-title"></dialog>
<div id="toast" class="app-toast" role="status" aria-live="polite" hidden></div>
<noscript><p class="noscript">فعّل JavaScript لاستخدام التقويم وإدارة الحجوزات.</p></noscript>
<script type="module" src="./js/main.js"></script>
</body>
</html>
